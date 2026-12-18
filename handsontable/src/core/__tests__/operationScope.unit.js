import { OperationScope } from '../operationScope';

describe('OperationScope', () => {
  let scope;
  let opened;
  let settled;

  beforeEach(() => {
    scope = new OperationScope();
    opened = [];
    settled = [];
    scope.addOpenListener(transaction => opened.push(transaction));
    scope.addSettleListener(transaction => settled.push(transaction));
  });

  it('should tell an open transaction also while the scope is suppressed', () => {
    expect(scope.isOpen()).toBe(false);

    scope.run('batch', undefined, () => {
      scope.suppress(() => {
        expect(scope.isActive()).toBe(false);
        expect(scope.isOpen()).toBe(true);
      });
    });

    scope.suppress(() => {
      expect(scope.isOpen()).toBe(false);
    });
    expect(scope.isOpen()).toBe(false);
  });

  it('should open a transaction for the outermost operation and settle it when the operation returns', () => {
    const result = scope.run('change', 'edit', () => {
      expect(scope.isActive()).toBe(true);
      expect(settled.length).toBe(0);

      return 'value';
    });

    expect(result).toBe('value');
    expect(opened.length).toBe(1);
    expect(settled.length).toBe(1);
    expect(settled[0]).toBe(opened[0]);
    expect(settled[0].name).toBe('change');
    expect(settled[0].source).toBe('edit');
    expect(scope.isActive()).toBe(false);
  });

  it('should join nested operations into the outer transaction and keep the outer name', () => {
    scope.run('batch', undefined, () => {
      scope.run('change', 'edit', () => {
        scope.run('insert_row', 'auto', () => {});
      });

      expect(settled.length).toBe(0);
    });

    expect(opened.length).toBe(1);
    expect(settled.length).toBe(1);
    expect(settled[0].name).toBe('batch');
    expect(settled[0].operations).toEqual(['batch', 'change', 'insert_row']);
    expect(settled[0].sources).toEqual([undefined, 'edit', 'auto']);
  });

  it('should open a new transaction for each sequential operation, with increasing ids', () => {
    scope.run('change', undefined, () => {});
    scope.run('remove_row', undefined, () => {});

    expect(settled.map(transaction => transaction.name)).toEqual(['change', 'remove_row']);
    expect(settled[1].id).toBeGreaterThan(settled[0].id);
  });

  it('should settle a transaction whose operation threw, mark it aborted and rethrow', () => {
    expect(() => {
      scope.run('change', undefined, () => {
        scope.run('insert_row', undefined, () => {
          throw new Error('boom');
        });
      });
    }).toThrow('boom');

    expect(settled.length).toBe(1);
    expect(settled[0].aborted).toBe(true);
    expect(scope.isActive()).toBe(false);

    // The scope is not stuck: the next operation opens a transaction of its own.
    scope.run('change', undefined, () => {});

    expect(settled.length).toBe(2);
    expect(settled[1].aborted).toBe(false);
  });

  it('should record journal entries only while journaling is on and a transaction is open', () => {
    scope.record({ type: 'insertRows', physicalIndex: 0, amount: 1 });

    scope.run('change', undefined, () => {
      scope.record({ type: 'insertRows', physicalIndex: 0, amount: 1 });
    });

    expect(settled[0].journal).toEqual([]);

    scope.setJournaling(true);
    scope.record({ type: 'insertRows', physicalIndex: 0, amount: 1 });

    scope.run('change', undefined, () => {
      expect(scope.getRecordingTransaction()).toBe(opened[1]);

      scope.record({ type: 'insertRows', physicalIndex: 2, amount: 3 });
    });

    expect(settled[1].journal).toEqual([{ type: 'insertRows', physicalIndex: 2, amount: 3 }]);
    expect(scope.getRecordingTransaction()).toBe(null);
  });

  describe('a hold that ends before a transaction of something else opens', () => {
    it('should run the callback once, before the other transaction opens, so the held one settles first', () => {
      const log = [];
      let hold;

      scope.addOpenListener(transaction => log.push(`open ${transaction.name}`));
      scope.addSettleListener(transaction => log.push(`settle ${transaction.name}`));
      scope.run('column_move', undefined, () => {
        hold = scope.hold(() => {
          log.push('yield');
          hold.resume(() => scope.describe({ finalColumnIndex: 2 }));
          hold.release();
        });
      });
      scope.run('change', 'edit', () => {});
      scope.run('change', 'edit', () => {});

      expect(log).toEqual([
        'open column_move', 'yield', 'settle column_move',
        'open change', 'settle change', 'open change', 'settle change',
      ]);
      expect(settled[0].details).toEqual({ finalColumnIndex: 2 });
    });

    it('should not run the callback for an operation inside the held transaction, or while suppressed', () => {
      const onForeignOperation = jest.fn();
      let hold;

      scope.run('column_move', undefined, () => {
        hold = scope.hold(onForeignOperation);
        scope.run('nested', undefined, () => {});
      });
      hold.resume(() => scope.run('column_move', undefined, () => {}));
      scope.suppress(() => scope.run('change', undefined, () => {}));

      expect(onForeignOperation).not.toHaveBeenCalled();
      expect(opened.length).toBe(1);
    });

    it('should not run the callback after the hold was released', () => {
      const onForeignOperation = jest.fn();
      let hold;

      scope.run('column_move', undefined, () => {
        hold = scope.hold(onForeignOperation);
      });
      hold.release();
      scope.run('change', undefined, () => {});

      expect(onForeignOperation).not.toHaveBeenCalled();
    });

    it('should take the bookkeeping of the grid into the held transaction, and not end it', () => {
      const onForeignOperation = jest.fn();
      let hold;

      scope.run('column_move', undefined, () => {
        hold = scope.hold(onForeignOperation);
      });

      const result = scope.runBookkeeping('batch', () => {
        expect(scope.current()).toBe(opened[0]);

        return 'measured';
      });

      expect(result).toBe('measured');
      expect(onForeignOperation).not.toHaveBeenCalled();
      expect(opened.length).toBe(1);
      expect(settled.length).toBe(0);

      hold.release();

      expect(settled.length).toBe(1);
    });

    it('should keep the held transaction open when the bookkeeping throws', () => {
      let hold;

      scope.run('column_move', undefined, () => {
        hold = scope.hold(() => {});
      });

      expect(() => scope.runBookkeeping('batch', () => {
        throw new Error('measure');
      })).toThrow('measure');
      expect(settled.length).toBe(0);

      hold.resume(() => scope.describe({ finalColumnIndex: 2 }));
      hold.release();

      expect(opened.length).toBe(1);
      expect(settled.length).toBe(1);
      expect(settled[0].aborted).toBe(false);
      expect(settled[0].details).toEqual({ finalColumnIndex: 2 });
    });

    it('should run the callback of each hold of one transaction, except of a released one', () => {
      const calls = [];
      const holds = [];

      scope.run('column_move', undefined, () => {
        ['first', 'second', 'third'].forEach((name) => {
          holds.push(scope.hold(() => calls.push(name)));
        });
      });
      holds[2].release();
      scope.run('change', undefined, () => {});

      expect(calls).toEqual(['first', 'second']);
    });

    it('should not run the callback of a transaction that settled because its continuation threw', () => {
      const onForeignOperation = jest.fn();
      let hold;

      scope.run('column_move', undefined, () => {
        hold = scope.hold(onForeignOperation);
      });

      expect(() => hold.resume(() => {
        throw new Error('continuation');
      })).toThrow('continuation');

      scope.run('change', undefined, () => {});

      expect(onForeignOperation).not.toHaveBeenCalled();
    });

    it('should run the bookkeeping as an operation of its own when no such hold is open', () => {
      scope.run('change', undefined, () => {
        scope.hold();
      });
      scope.runBookkeeping('batch', () => {});

      expect(opened.map(transaction => transaction.name)).toEqual(['change', 'batch']);
      expect(settled.map(transaction => transaction.name)).toEqual(['batch']);
    });
  });

  it('should keep a held transaction open until the hold is released, recording what its continuation writes', () => {
    let hold;

    scope.setJournaling(true);
    scope.run('change', 'edit', () => {
      hold = scope.hold();
    });

    // The operation returned, but the change it made waits for a validator.
    expect(settled.length).toBe(0);
    expect(scope.isActive()).toBe(false);

    // Another action in between opens a transaction of its own.
    scope.run('remove_row', undefined, () => {
      scope.record({ type: 'removeRows', physicalIndexes: [4], rows: [], accessorValues: [], metas: [] });
    });

    expect(settled.map(transaction => transaction.name)).toEqual(['remove_row']);

    hold.resume(() => {
      expect(scope.current()).toBe(opened[0]);

      scope.record({ type: 'insertRows', physicalIndex: 9, amount: 1 });
    });

    expect(settled.length).toBe(1);
    expect(scope.isActive()).toBe(false);

    hold.release();

    expect(settled.map(transaction => transaction.name)).toEqual(['remove_row', 'change']);
    expect(settled[1].journal).toEqual([{ type: 'insertRows', physicalIndex: 9, amount: 1 }]);
  });

  it('should settle a transaction once, after the operation, when its hold resumes and releases synchronously', () => {
    scope.run('change', undefined, () => {
      const hold = scope.hold();

      hold.resume(() => {
        expect(scope.current()).toBe(opened[0]);
      });
      hold.release();

      expect(settled.length).toBe(0);
    });

    expect(opened.length).toBe(1);
    expect(settled.length).toBe(1);
  });

  it('should ignore a second release of the same hold', () => {
    let firstHold;
    let secondHold;

    scope.run('change', undefined, () => {
      firstHold = scope.hold();
      secondHold = scope.hold();
    });

    firstHold.release();
    firstHold.release();

    expect(settled.length).toBe(0);

    secondHold.release();

    expect(settled.length).toBe(1);
  });

  it('should mark a held transaction aborted when its continuation throws, and still let the hold release it', () => {
    let hold;

    scope.run('change', undefined, () => {
      hold = scope.hold();
    });

    expect(() => hold.resume(() => {
      throw new Error('validator boom');
    })).toThrow('validator boom');

    expect(scope.isActive()).toBe(false);

    hold.release();

    expect(settled.length).toBe(1);
    expect(settled[0].aborted).toBe(true);
  });

  // A validator that throws never leaves the validators queue, so the hold of the change waiting for
  // the queue is never released. The transaction settles without it.
  describe('when a continuation throws', () => {
    let outer;
    let inner;

    beforeEach(() => {
      scope.setJournaling(true);
      scope.run('batch', 'edit', () => {
        outer = scope.hold();
        inner = scope.hold();
        scope.record({ type: 'insertRows', physicalIndex: 0, amount: 1 });
      });

      expect(() => inner.resume(() => {
        throw new Error('validator boom');
      })).toThrow('validator boom');

      inner.release();
    });

    it('should settle the transaction, aborted, without waiting for its other holds', () => {
      expect(settled.length).toBe(1);
      expect(settled[0].aborted).toBe(true);

      outer.release();

      expect(settled.length).toBe(1);
    });

    it('should run a hold resumed afterwards as an operation of its own', () => {
      const late = outer.resume(() => {
        scope.record({ type: 'insertRows', physicalIndex: 5, amount: 1 });

        return scope.current();
      });

      outer.release();

      expect(settled.length).toBe(2);
      expect(settled[1]).toBe(late);
      expect(late.name).toBe('batch');
      expect(late.journal).toEqual([{ type: 'insertRows', physicalIndex: 5, amount: 1 }]);
      expect(settled[0].journal).toEqual([{ type: 'insertRows', physicalIndex: 0, amount: 1 }]);
    });
  });

  it('should open no transaction and record nothing while suppressed', () => {
    scope.setJournaling(true);

    const result = scope.suppress(() => {
      scope.run('change', undefined, () => {
        expect(scope.current()).toBe(null);
        expect(scope.getRecordingTransaction()).toBe(null);

        scope.record({ type: 'insertRows', physicalIndex: 0, amount: 1 });

        const hold = scope.hold();

        expect(hold.resume(() => 'direct')).toBe('direct');
        hold.release();
      });

      return 'suppressed';
    });

    expect(result).toBe('suppressed');
    expect(opened.length).toBe(0);
    expect(settled.length).toBe(0);
    expect(scope.isSuppressed()).toBe(false);
  });

  it('should not journal inside a suppressed call made from within an open transaction', () => {
    scope.setJournaling(true);

    scope.run('change', undefined, () => {
      scope.suppress(() => {
        scope.record({ type: 'insertRows', physicalIndex: 1, amount: 1 });
      });

      scope.record({ type: 'insertRows', physicalIndex: 2, amount: 1 });
    });

    expect(settled.length).toBe(1);
    expect(settled[0].journal).toEqual([{ type: 'insertRows', physicalIndex: 2, amount: 1 }]);
  });

  it('should release its suppression when the suppressed callback throws', () => {
    expect(() => scope.suppress(() => {
      throw new Error('boom');
    })).toThrow('boom');

    expect(scope.isSuppressed()).toBe(false);

    scope.run('change', undefined, () => {});

    expect(settled.length).toBe(1);
  });

  it('should stop notifying listeners that were removed', () => {
    const lateListener = jest.fn();

    scope.addSettleListener(lateListener);
    scope.removeSettleListener(lateListener);
    scope.run('change', undefined, () => {});

    expect(lateListener).not.toHaveBeenCalled();
  });

  it('should settle nothing after destroy, even for a transaction held before it', () => {
    let hold;

    scope.run('change', undefined, () => {
      hold = scope.hold();
    });

    scope.destroy();
    hold.release();

    expect(settled.length).toBe(0);
  });

  // A listener that throws while a transaction opens (UndoRedo captures the grid state there) must not
  // leave the transaction on the stack: every later operation would join it and nothing would settle.
  it('should not leave a transaction open when an open listener throws', () => {
    const callback = jest.fn();
    const failOnce = jest.fn(() => {
      throw new Error('capture boom');
    });

    scope.addOpenListener(failOnce);

    expect(() => scope.run('change', undefined, callback)).toThrow('capture boom');
    expect(callback).not.toHaveBeenCalled();
    expect(scope.isActive()).toBe(false);

    scope.removeOpenListener(failOnce);
    scope.run('alter', undefined, () => {});

    expect(settled.map(transaction => transaction.name)).toEqual(['alter']);
    expect(settled[0].id).toBeGreaterThan(opened[0].id);
  });

  it('should settle once when the last hold is released inside its own continuation', () => {
    let hold;

    scope.run('change', undefined, () => {
      hold = scope.hold();
    });

    hold.resume(() => hold.release());

    expect(settled.length).toBe(1);
    expect(settled[0].holds).toBe(0);
    expect(settled[0].depth).toBe(0);
  });

  it('should settle once, when the outer hold releases, when one hold is released inside another\'s continuation', () => {
    let outer;
    let inner;

    scope.run('change', undefined, () => {
      outer = scope.hold();
      inner = scope.hold();
    });

    outer.resume(() => inner.release());

    expect(settled.length).toBe(0);

    outer.release();

    expect(settled.length).toBe(1);
  });

  it('should settle once, aborted, when a hold is released inside a continuation that throws', () => {
    let hold;

    scope.run('change', undefined, () => {
      hold = scope.hold();
    });

    expect(() => hold.resume(() => {
      hold.release();
      throw new Error('boom');
    })).toThrow('boom');

    expect(settled.length).toBe(1);
    expect(settled[0].aborted).toBe(true);
  });

  it('should resume a hold taken while suppressed inside a suppression, opening nothing', () => {
    let hold;

    scope.run('restore', undefined, () => {
      scope.suppress(() => {
        hold = scope.hold();
      });
    });

    const suppressedInside = hold.resume(() => {
      scope.run('change', undefined, () => {});

      return scope.isSuppressed();
    });

    hold.release();

    expect(suppressedInside).toBe(true);
    expect(settled.map(transaction => transaction.name)).toEqual(['restore']);
  });

  describe('after-settle listeners', () => {
    it('should run after every settle listener, also one added later', () => {
      const order = [];

      scope.addAfterSettleListener(() => order.push('after'));
      scope.addSettleListener(() => order.push('late settle'));
      scope.run('change', undefined, () => {});

      expect(order).toEqual(['late settle', 'after']);
      expect(settled.length).toBe(1);
    });

    it('should let a write made in an after-settle listener open a transaction of its own, after the first', () => {
      const names = [];
      const writeOnce = jest.fn(() => {
        scope.removeAfterSettleListener(writeOnce);
        scope.run('reply', undefined, () => {});
      });

      scope.addSettleListener(transaction => names.push(transaction.name));
      scope.addAfterSettleListener(writeOnce);
      scope.run('change', undefined, () => {});

      expect(names).toEqual(['change', 'reply']);
      expect(writeOnce).toHaveBeenCalledTimes(1);
    });

    it('should run the other after-settle listeners when one throws, and rethrow its error after them', () => {
      const second = jest.fn();

      scope.addAfterSettleListener(() => {
        throw new Error('listener boom');
      });
      scope.addAfterSettleListener(second);

      expect(() => scope.run('change', undefined, () => {})).toThrow('listener boom');
      expect(second).toHaveBeenCalledTimes(1);
      expect(settled.length).toBe(1);
      expect(scope.isOpen()).toBe(false);
    });

    it('should let the error of the operation through when an after-settle listener throws too', () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      const second = jest.fn();
      const listenerError = new Error('listener boom');

      scope.addAfterSettleListener(() => {
        throw listenerError;
      });
      scope.addAfterSettleListener(second);

      try {
        expect(() => scope.run('change', undefined, () => {
          throw new Error('operation boom');
        })).toThrow('operation boom');
        expect(second).toHaveBeenCalledTimes(1);
        expect(settled.length).toBe(1);
        expect(settled[0].aborted).toBe(true);
        expect(scope.isOpen()).toBe(false);
        // The listener's error is not lost: it is reported, since only one error can be thrown.
        expect(consoleError).toHaveBeenCalledWith(listenerError);
      } finally {
        consoleError.mockRestore();
      }
    });

    it('should run after the settle listeners of a held transaction, when its last hold is released', () => {
      const after = jest.fn(() => expect(settled.length).toBe(1));
      let hold;

      scope.addAfterSettleListener(after);
      scope.run('change', undefined, () => {
        hold = scope.hold();
      });

      expect(after).not.toHaveBeenCalled();

      hold.release();

      expect(after).toHaveBeenCalledTimes(1);
    });

    it('should stop calling a removed after-settle listener and call none after destroy', () => {
      const removed = jest.fn();
      const kept = jest.fn();

      scope.addAfterSettleListener(removed);
      scope.addAfterSettleListener(kept);
      scope.removeAfterSettleListener(removed);
      scope.run('change', undefined, () => {});
      scope.destroy();
      scope.run('change', undefined, () => {});

      expect(removed).not.toHaveBeenCalled();
      expect(kept).toHaveBeenCalledTimes(1);
    });
  });
});

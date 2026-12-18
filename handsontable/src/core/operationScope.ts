import type { JournalOp } from '../dataMap/dataJournal';
import { error as logError } from '../helpers/console';

/**
 * One user action, from the first mutating call to the moment it settles. Every operation that runs
 * while it is open – a nested `setDataAtCell`, an `alter` inside a `batch`, the rows `minSpareRows`
 * adds behind a paste – joins it instead of opening one of its own, so the action is recorded as a
 * single step.
 */
export interface OperationTransaction {
  /**
   * A number unique within the grid's lifetime, increasing in the order the transactions opened.
   */
  readonly id: number;
  /**
   * The name of the outermost operation. It describes the whole transaction.
   */
  readonly name: string;
  /**
   * The source of the outermost operation.
   */
  readonly source: string | undefined;
  /**
   * The name of every operation that ran inside the transaction, the outermost one first.
   */
  readonly operations: string[];
  /**
   * The source of every operation that ran inside the transaction, in the same order as `operations`.
   */
  readonly sources: Array<string | undefined>;
  /**
   * The ordered record of data and cell meta changes the transaction made. Filled only while
   * journaling is enabled (see `OperationScope#setJournaling`).
   */
  readonly journal: JournalOp[];
  /**
   * Public details the outermost operation attached to the transaction (see
   * `OperationScope#describe`) – for example the index an `alter()` call was given. UndoRedo hands
   * them to its hooks as fields of the undo step.
   */
  readonly details: Record<string, unknown>;
  /**
   * How many synchronous operations of this transaction are still running.
   */
  depth: number;
  /**
   * How many asynchronous continuations (a validator the change waits for) are still pending.
   */
  holds: number;
  /**
   * Set when an operation of this transaction threw.
   */
  aborted: boolean;
}

/**
 * A pending asynchronous continuation of a transaction. `resume()` runs the continuation inside the
 * transaction it was taken from, and `release()` tells the scope that nothing more will run for it.
 */
export interface OperationHold {
  /**
   * Runs the callback inside the transaction the hold was taken from.
   */
  resume<T>(callback: () => T): T;
  /**
   * Releases the hold. The transaction settles once no operation of it runs and no hold is left.
   */
  release(): void;
}

/**
 * A hold that ends before something else opens a transaction.
 */
interface YieldingHold {
  transaction: OperationTransaction;
  onForeignOperation: () => void;
}

type OpenListener = (transaction: OperationTransaction) => void;
type SettleListener = (transaction: OperationTransaction) => void;

/**
 * The hold handed out when no transaction is open. Its continuation runs as a plain call.
 */
const DETACHED_HOLD: OperationHold = Object.freeze({
  resume: <T>(callback: () => T): T => callback(),
  release: () => {},
});

/**
 * Groups the grid's mutating operations into transactions – one per user action.
 *
 * Core opens an operation in each mutating entry point (`setDataAtCell`, `alter`, `setCellMeta`,
 * `batch`, ...) and plugins open one in each public mutator. The first operation opens a
 * transaction, the ones nested inside it only join it, and the transaction settles when the last of
 * them returns. A change that waits for an asynchronous validator takes a hold, so its transaction
 * settles only once the change has been applied.
 *
 * The scope never swallows an error: an operation that throws marks the transaction as aborted and
 * still closes it, so a failed operation cannot leave the scope stuck open. A continuation that throws
 * settles its transaction without waiting for the transaction's other holds, which may never be
 * released; a hold of it resumed later runs as an operation of its own.
 */
export class OperationScope {
  /**
   * The transactions running right now. The top one receives the journal entries. There is
   * normally at most one: a held transaction leaves the stack until its continuation resumes.
   */
  #stack: OperationTransaction[] = [];
  /**
   * The id the next transaction gets.
   */
  #nextId = 1;
  /**
   * How many suppression scopes are open. While it is above zero no transaction opens and nothing
   * is journaled.
   */
  #suppressDepth = 0;
  /**
   * Tells whether the write paths record journal entries. Off until a consumer (UndoRedo) asks for
   * them, so a grid without one pays nothing on its write paths.
   */
  #journaling = false;
  /**
   * Called when a new transaction opens.
   */
  #openListeners = new Set<OpenListener>();
  /**
   * Called when a transaction settles.
   */
  #settleListeners = new Set<SettleListener>();
  /**
   * Called when a transaction settled, after every settle listener (UndoRedo records the step there). A
   * listener here can make its own changes, which open a transaction of their own, recorded after this one.
   */
  #afterSettleListeners = new Set<SettleListener>();
  /**
   * The transactions that settled, so none settles twice.
   */
  #settled = new WeakSet<OperationTransaction>();
  /**
   * The transactions whose continuation threw. Another hold of such a transaction may never be
   * released – a validator that throws never leaves the validators queue, so the change waiting for
   * the queue never resumes – so it settles as soon as none of its operations runs.
   */
  #broken = new WeakSet<OperationTransaction>();
  /**
   * The holds that end before something else opens a transaction (`hold(onForeignOperation)`), in the order they
   * were taken. A hold leaves the set when it is released, and when its transaction settles.
   */
  #yieldingHolds: Set<YieldingHold> = new Set();
  /**
   * The order each journal entry was recorded in, across every transaction – what puts the entries of
   * two transactions that ran interleaved back into one sequence.
   */
  #entryOrder = new WeakMap<JournalOp, number>();
  /**
   * The order the next journal entry gets.
   */
  #nextEntryOrder = 1;
  /**
   * The hold handed out while the scope is suppressed. Its continuation runs suppressed too: an
   * asynchronous continuation keeps the recording context of the call that started it, so a validator
   * answering after an undo returned does not record what it writes.
   */
  #suppressedHold: OperationHold = Object.freeze({
    resume: <T>(callback: () => T): T => this.suppress(callback),
    release: () => {},
  });

  /**
   * Returns the transaction the next journal entry belongs to, or `null` when no transaction is
   * open or the scope is suppressed.
   *
   * @returns {OperationTransaction|null}
   */
  current(): OperationTransaction | null {
    if (this.#suppressDepth > 0) {
      return null;
    }

    return this.#stack[this.#stack.length - 1] ?? null;
  }

  /**
   * Tells whether a transaction is open (and the scope is not suppressed).
   *
   * @returns {boolean}
   */
  isActive(): boolean {
    return this.current() !== null;
  }

  /**
   * Tells whether a transaction is open, also while the scope is suppressed: a suppressed pass (a data load, a
   * settings update) can run inside an operation, which settles after it. `isActive()` answers `false` there.
   *
   * @returns {boolean}
   */
  isOpen(): boolean {
    return this.#stack.length > 0;
  }

  /**
   * Tells whether the scope is suppressed.
   *
   * @returns {boolean}
   */
  isSuppressed(): boolean {
    return this.#suppressDepth > 0;
  }

  /**
   * Turns the journal on or off.
   *
   * @param {boolean} enabled `true` to record journal entries.
   */
  setJournaling(enabled: boolean) {
    this.#journaling = enabled;
  }

  /**
   * Returns the transaction a write path should record its journal entry in, or `null` when
   * nothing is to be recorded (journaling is off, no transaction is open, or the scope is
   * suppressed). Write paths call it once and skip the extra reads a journal entry needs when it
   * returns `null`.
   *
   * @returns {OperationTransaction|null}
   */
  getRecordingTransaction(): OperationTransaction | null {
    return this.#journaling ? this.current() : null;
  }

  /**
   * Appends a journal entry to the recording transaction. Does nothing when no transaction records.
   *
   * @param {object} journalOp The entry to append.
   */
  record(journalOp: JournalOp) {
    const transaction = this.getRecordingTransaction();

    if (transaction !== null) {
      this.append(transaction, journalOp);
    }
  }

  /**
   * Appends a journal entry to a transaction and stamps the order it was recorded in.
   *
   * @param {OperationTransaction} transaction The transaction.
   * @param {object} journalOp The entry to append.
   */
  append(transaction: OperationTransaction, journalOp: JournalOp) {
    transaction.journal.push(journalOp);
    this.#entryOrder.set(journalOp, this.#nextEntryOrder);
    this.#nextEntryOrder += 1;
  }

  /**
   * Returns the order a journal entry was recorded in, across every transaction.
   *
   * @param {object} journalOp The entry.
   * @returns {number} `0` for an entry this scope did not record.
   */
  getEntryOrder(journalOp: JournalOp): number {
    return this.#entryOrder.get(journalOp) ?? 0;
  }

  /**
   * Tells whether no journal entry was recorded after the given one, in any transaction. A change may
   * be merged into an earlier entry only then, or it would be replayed out of order when its step is
   * put together with another transaction's.
   *
   * @param {object} journalOp The entry.
   * @returns {boolean}
   */
  isLatestEntry(journalOp: JournalOp): boolean {
    return this.#entryOrder.get(journalOp) === this.#nextEntryOrder - 1;
  }

  /**
   * Attaches public details to the open transaction – but only when called from the outermost
   * operation itself. A nested operation describes nothing: the transaction is the outer action,
   * and the details of one of its parts (the index of an `alter()` inside a `batch()`) would
   * misdescribe it.
   *
   * @param {object} details The details to merge in.
   */
  describe(details: Record<string, unknown>) {
    const transaction = this.current();

    if (transaction !== null && transaction.depth === 1) {
      Object.assign(transaction.details, details);
    }
  }

  /**
   * Runs the callback as an operation. Nested inside an open transaction, it joins it; otherwise it
   * opens a new one, which settles when the callback returns (or throws).
   *
   * @param {string} name The operation name.
   * @param {string|undefined} source The operation source.
   * @param {Function} callback The operation.
   * @returns {*} The callback's return value.
   */
  run<T>(name: string, source: string | undefined, callback: () => T): T {
    this.enter(name, source);

    let threw = true;

    try {
      const result = callback();

      threw = false;

      return result;
    } finally {
      this.leave(threw);
    }
  }

  /**
   * Runs the callback as an operation of the grid's own bookkeeping (a measured size, the page of an
   * automatic page size), which changes nothing a user did. It is `run()`, except that a step a gesture holds
   * open between its steps (`hold(onForeignOperation)`) takes it in and goes on, instead of ending. Bookkeeping
   * that throws does not settle that step, because the gesture did not fail.
   *
   * @param {string} name The operation name.
   * @param {Function} callback The operation.
   * @returns {*} The callback's return value.
   */
  runBookkeeping<T>(name: string, callback: () => T): T {
    if (this.#suppressDepth === 0 && this.#stack.length === 0) {
      const [held] = this.#yieldingHolds;

      if (held) {
        return this.#runInside(held.transaction, callback, false);
      }
    }

    return this.run(name, undefined, callback);
  }

  /**
   * Starts an operation. Each call must be matched by one `leave()` call – prefer `run()`.
   *
   * @param {string} name The operation name.
   * @param {string|undefined} source The operation source.
   */
  enter(name: string, source: string | undefined) {
    if (this.#suppressDepth > 0) {
      return;
    }

    const openTransaction = this.#stack[this.#stack.length - 1];

    if (openTransaction) {
      openTransaction.depth += 1;
      openTransaction.operations.push(name);
      openTransaction.sources.push(source);

      return;
    }

    this.#yieldHolds();

    const transaction: OperationTransaction = {
      id: this.#nextId,
      name,
      source,
      operations: [name],
      sources: [source],
      journal: [],
      details: {},
      depth: 1,
      holds: 0,
      aborted: false,
    };

    this.#nextId += 1;
    this.#stack.push(transaction);

    // `enter()` either opens the transaction or does not: a listener that throws takes it off the
    // stack again, or every later operation would join it and nothing would settle anymore. The
    // caller's `leave()` never runs, since `run()` enters outside its `try`.
    try {
      this.#openListeners.forEach(listener => listener(transaction));
    } catch (error) {
      this.#stack.splice(this.#stack.lastIndexOf(transaction), 1);
      throw error;
    }
  }

  /**
   * Ends the operation started by the matching `enter()` call.
   *
   * @param {boolean} [threw=false] `true` when the operation threw.
   */
  leave(threw = false) {
    if (this.#suppressDepth > 0) {
      return;
    }

    const transaction = this.#stack[this.#stack.length - 1];

    if (!transaction) {
      return;
    }

    if (threw) {
      transaction.aborted = true;
    }

    transaction.depth -= 1;

    if (transaction.depth > 0) {
      return;
    }

    this.#stack.pop();
    this.#settleIfDone(transaction);
  }

  /**
   * Takes a hold on the open transaction, so it does not settle until the hold is released. Used by
   * a change that waits for an asynchronous validator: the transaction must record the values the
   * change writes once the validator answers.
   *
   * A hold a gesture keeps between its steps (a keyboard move) passes `onForeignOperation`, which runs
   * right before a transaction of something else opens. The gesture ends there and releases the hold, so
   * its step settles with the state it made. Otherwise the state before the other step, read as that one
   * opens, already holds the gesture's changes, and they end up in no step at all. `runBookkeeping()`
   * does not count as something else.
   *
   * @param {Function} [onForeignOperation] Called once, before a transaction of something else opens.
   * @returns {OperationHold}
   */
  hold(onForeignOperation?: () => void): OperationHold {
    if (this.#suppressDepth > 0) {
      return this.#suppressedHold;
    }

    const transaction = this.current();

    if (transaction === null) {
      return DETACHED_HOLD;
    }

    transaction.holds += 1;

    const yieldingHold = onForeignOperation ? { transaction, onForeignOperation } : null;

    if (yieldingHold) {
      this.#yieldingHolds.add(yieldingHold);
    }

    let released = false;

    return {
      resume: <T>(callback: () => T): T => {
        if (released || this.#suppressDepth > 0) {
          return callback();
        }

        // A transaction that settled early (its other continuation threw) is recorded already, so
        // what arrives late is an operation of its own.
        if (this.#settled.has(transaction)) {
          return this.run(transaction.name, transaction.source, callback);
        }

        return this.#runInside(transaction, callback);
      },
      release: () => {
        if (released) {
          return;
        }

        released = true;
        transaction.holds -= 1;

        if (yieldingHold) {
          this.#yieldingHolds.delete(yieldingHold);
        }

        this.#settleIfDone(transaction);
      },
    };
  }

  /**
   * Runs the callback with nothing recorded and no transaction opened – used while a recorded state
   * is being restored, so the restore cannot record itself.
   *
   * @param {Function} callback The callback to run.
   * @returns {*} The callback's return value.
   */
  suppress<T>(callback: () => T): T {
    this.#suppressDepth += 1;

    try {
      return callback();
    } finally {
      this.#suppressDepth -= 1;
    }
  }

  /**
   * Registers a listener called when a new transaction opens.
   *
   * @param {Function} listener The listener.
   */
  addOpenListener(listener: OpenListener) {
    this.#openListeners.add(listener);
  }

  /**
   * Removes a listener registered by `addOpenListener()`.
   *
   * @param {Function} listener The listener.
   */
  removeOpenListener(listener: OpenListener) {
    this.#openListeners.delete(listener);
  }

  /**
   * Registers a listener called when a transaction settles.
   *
   * @param {Function} listener The listener.
   */
  addSettleListener(listener: SettleListener) {
    this.#settleListeners.add(listener);
  }

  /**
   * Removes a listener registered by `addSettleListener()`.
   *
   * @param {Function} listener The listener.
   */
  removeSettleListener(listener: SettleListener) {
    this.#settleListeners.delete(listener);
  }

  /**
   * Registers a listener called once a transaction settled and every settle listener ran, whenever it was
   * added. A listener that throws does not keep the others from running; the first error is thrown after them,
   * or reported to the console when the transaction was aborted by an error of its own, which is thrown.
   *
   * @param {Function} listener The listener.
   */
  addAfterSettleListener(listener: SettleListener) {
    this.#afterSettleListeners.add(listener);
  }

  /**
   * Removes a listener registered by `addAfterSettleListener()`.
   *
   * @param {Function} listener The listener.
   */
  removeAfterSettleListener(listener: SettleListener) {
    this.#afterSettleListeners.delete(listener);
  }

  /**
   * Drops every open transaction and listener. Nothing settles after this call.
   */
  destroy() {
    this.#stack.length = 0;
    this.#openListeners.clear();
    this.#settleListeners.clear();
    this.#afterSettleListeners.clear();
    this.#yieldingHolds.clear();
    this.#journaling = false;
  }

  /**
   * Runs a held transaction's continuation. The transaction goes back on top of the stack for the
   * duration of the callback, so the writes it makes are journaled into it rather than into
   * whatever transaction happens to be open when the validator answers.
   *
   * @param {OperationTransaction} transaction The held transaction.
   * @param {Function} callback The continuation.
   * @param {boolean} [settlesOnError=true] Whether a callback that throws aborts the transaction and settles it
   * without waiting for its holds.
   * @returns {*} The callback's return value.
   */
  #runInside<T>(transaction: OperationTransaction, callback: () => T, settlesOnError = true): T {
    const isOpen = this.#stack.includes(transaction);

    if (!isOpen) {
      this.#stack.push(transaction);
    }

    transaction.depth += 1;

    let threw = true;

    try {
      const result = callback();

      threw = false;

      return result;
    } finally {
      if (threw && settlesOnError) {
        transaction.aborted = true;
        this.#broken.add(transaction);
      }

      transaction.depth -= 1;

      if (!isOpen) {
        const position = this.#stack.lastIndexOf(transaction);

        if (position !== -1) {
          this.#stack.splice(position, 1);
        }
      }

      // The last hold can be released inside its own continuation, while `depth` still counted it.
      this.#settleIfDone(transaction);
    }
  }

  /**
   * Tells the gestures that hold a step open to end, before a transaction of something else opens.
   */
  #yieldHolds() {
    Array.from(this.#yieldingHolds).forEach((yieldingHold) => {
      // ending one gesture can release another hold of the snapshot, or settle its transaction
      if (this.#yieldingHolds.delete(yieldingHold)) {
        yieldingHold.onForeignOperation();
      }
    });
  }

  /**
   * Settles a transaction once none of its operations runs and no hold is left – or, for one whose
   * continuation threw, once none of its operations runs.
   *
   * @param {OperationTransaction} transaction The transaction.
   */
  #settleIfDone(transaction: OperationTransaction) {
    if (transaction.depth === 0 && (transaction.holds === 0 || this.#broken.has(transaction))) {
      this.#settle(transaction);
    }
  }

  /**
   * Hands a finished transaction to the settle listeners, once.
   *
   * @param {OperationTransaction} transaction The transaction.
   */
  #settle(transaction: OperationTransaction) {
    if (this.#settled.has(transaction)) {
      return;
    }

    this.#settled.add(transaction);
    this.#yieldingHolds.forEach((yieldingHold) => {
      if (yieldingHold.transaction === transaction) {
        this.#yieldingHolds.delete(yieldingHold);
      }
    });
    this.#settleListeners.forEach(listener => listener(transaction));

    if (this.#afterSettleListeners.size > 0) {
      this.#runAfterSettleListeners(transaction);
    }
  }

  /**
   * Hands a settled transaction to the after-settle listeners. Each one runs even when one before it threw, and
   * the first error is thrown once all of them ran. Not for a transaction an operation's own error aborted:
   * that error is on its way to the caller, so the listener's error is reported to the console instead.
   *
   * @param {OperationTransaction} transaction The transaction.
   */
  #runAfterSettleListeners(transaction: OperationTransaction) {
    let firstError: { error: unknown } | null = null;

    Array.from(this.#afterSettleListeners).forEach((listener) => {
      try {
        listener(transaction);
      } catch (error) {
        firstError ??= { error };
      }
    });

    if (firstError === null) {
      return;
    }

    const { error } = firstError as { error: unknown };

    // The transaction settles inside a `finally` block. Thrown from there, the listener's error would take
    // the place of the error that aborted the operation, and the caller would never see what failed first.
    if (transaction.aborted) {
      logError(error);

      return;
    }

    throw error;
  }
}

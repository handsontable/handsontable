import EventManager from '../../../eventManager';
import { createUiContext } from '../context';

describe('createUiContext', () => {
  const hotWith = (ariaTags?: boolean) => ({
    rootDocument: document,
    themeManager: null,
    getSettings: () => ({ ariaTags }),
  }) as unknown as Parameters<typeof createUiContext>[0];

  it('takes the document, the event manager, and the instance as the icon host', async() => {
    const hot = hotWith(true);
    const eventManager = new EventManager({});
    const context = createUiContext(hot, eventManager);

    expect(context.rootDocument).toBe(document);
    expect(context.eventManager).toBe(eventManager);
    expect(context.iconHost).toBe(hot);
    expect(context.ariaTags).toBe(true);
  });

  it('reads ariaTags as truthy, the way core reads the setting', async() => {
    const eventManager = new EventManager({});

    expect(createUiContext(hotWith(true), eventManager).ariaTags).toBe(true);
    expect(createUiContext(hotWith(false), eventManager).ariaTags).toBe(false);
    expect(createUiContext(hotWith(null as unknown as boolean), eventManager).ariaTags).toBe(false);
  });
});

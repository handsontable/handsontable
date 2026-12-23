import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  afterLoadData(first: any, second: any) {
    save(first, second);
  },
});


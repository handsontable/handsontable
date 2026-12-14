import Handsontable from 'handsontable';

const tabs = document.querySelectorAll('div.ht-sheets-bar__tab[role="button"]');
const buttons = bar.querySelectorAll('[role=button].ht-sheets-bar__tab');
const divs = bar.querySelectorAll('.ht-sheets-bar__tabs > div.ht-sheets-bar__tab');

const typed = bar.querySelector('div[role="button"].ht-sheets-bar__tab');

// A selector by the class alone still matches.
const all = document.querySelectorAll('.ht-sheets-bar__tab');
const active = document.querySelector('.ht-sheets-bar__tab--active');
const button = document.querySelector('button.ht-sheets-bar__tab');
const other = document.querySelector('div.my-tab[role="button"]');

new Handsontable(document.querySelector('#grid'), { sheetsBar: true });

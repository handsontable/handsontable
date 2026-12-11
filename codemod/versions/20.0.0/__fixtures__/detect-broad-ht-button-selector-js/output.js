import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { pagination: true });

// TODO(handsontable-codemod 20.0.0/broad-ht-button-selector): Check that this .ht-button selector or query should also reach the pagination and sheets bar... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-and-sheets-bar-buttons-are-shared-buttons
const buttons = document.querySelector('#grid').querySelectorAll('.ht-button');
// TODO(handsontable-codemod 20.0.0/broad-ht-button-selector): Check that this .ht-button selector or query should also reach the pagination and sheets bar... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-and-sheets-bar-buttons-are-shared-buttons
const hovered = document.querySelector('.handsontable .ht-button:hover');
// TODO(handsontable-codemod 20.0.0/broad-ht-button-selector): Check that this .ht-button selector or query should also reach the pagination and sheets bar... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-and-sheets-bar-buttons-are-shared-buttons
const live = document.getElementById('grid').getElementsByClassName('ht-button');
// TODO(handsontable-codemod 20.0.0/broad-ht-button-selector): Check that this .ht-button selector or query should also reach the pagination and sheets bar... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-and-sheets-bar-buttons-are-shared-buttons
const styles = `
  .handsontable .ht-button {
    color: red;
  }
`;
// TODO(handsontable-codemod 20.0.0/broad-ht-button-selector): Check that this .ht-button selector or query should also reach the pagination and sheets bar... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-pagination-and-sheets-bar-buttons-are-shared-buttons
const media = `
  @media (min-width: 600px) {
    .ht-button {
      color: red;
    }
  }
`;

buttons.forEach((button) => {
  button.classList.add('my-button');
});

import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { pagination: true });

const buttons = document.querySelector('#grid').querySelectorAll('.ht-button');
const hovered = document.querySelector('.handsontable .ht-button:hover');
const live = document.getElementById('grid').getElementsByClassName('ht-button');

buttons.forEach((button) => {
  button.classList.add('my-button');
});

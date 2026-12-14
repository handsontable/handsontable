import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { pagination: true });

const buttons = document.querySelector('#grid').querySelectorAll('.ht-button');
const hovered = document.querySelector('.handsontable .ht-button:hover');
const live = document.getElementById('grid').getElementsByClassName('ht-button');
const styles = `
  .handsontable .ht-button {
    color: red;
  }
`;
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

import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { pagination: true });

const dialogButtons = document.querySelectorAll('.ht-dialog .ht-button');
const primary = document.querySelector('.ht-button.ht-button--primary');
const isButton = element => element.classList.contains('ht-button');
const icons = document.getElementsByClassName('ht-button__icon');
const direct = document.querySelectorAll('#grid > .ht-button');
const inBars = document.querySelectorAll('.ht-button:not(.ht-page-navigation-section__button):not(.ht-sheets-bar__button)');

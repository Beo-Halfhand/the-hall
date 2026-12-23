// The terms page (/terms, 11-11): the nav and the footer, nothing else. The words are in the page.
import { mountSupport } from './support.js';
import { mountNav } from './nav.js';

mountNav({});
mountSupport(document.getElementById('support'));

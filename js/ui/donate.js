// Small "Donate" tag in the top right corner, on the title screen and while playing. It posts PayPal's standard
// donate form in a new tab. It lives outside #ui so it stays clickable above the "click to continue" cover.
// Nothing here is affiliated with Purdue: the money goes to the developer.
import { h } from './dom.js';

// kept in two pieces so address-harvesting bots do not pick it out of the source
const PAYPAL = ['aarushsri1000', 'gmail.com'];
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5.2 15.9 2.8 12.6 2.8 9.2 2.8 6.4 5 4.4 7.5 4.4c1.9 0 3.5 1 4.5 2.6 1-1.6 2.6-2.6 4.5-2.6 2.500 0 4.7 2 4.7 4.8 0 3.400-2.400 6.700-9.200 11.300Z" fill="#b5452f" stroke="#241e19" stroke-width="1.8" stroke-linejoin="round"/></svg>';

export function donateTag() {
  const field = (name, value = '') => h('input', { type: 'hidden', name, value });
  const business = field('business');
  return h('form', {
    class: 'pu-tip', action: 'https://www.paypal.com/donate', method: 'post', target: '_blank', rel: 'noopener noreferrer',
    onsubmit: (e) => { business.value = PAYPAL.join('@'); const b = e.submitter; setTimeout(() => b?.blur(), 0); }, // so Space cannot press it again
  },
    business, field('currency_code', 'USD'), field('no_recurring', '0'), field('item_name', 'Purdue Simulator (unofficial fan project)'),
    h('button', { type: 'submit', title: 'Donate to the developer (not to Purdue University). Opens PayPal in a new tab.', 'aria-label': 'Donate to the developer with PayPal',
      onmousedown: (e) => e.preventDefault() }, // a click must not take the keyboard away from the game
      h('i', { html: HEART, 'aria-hidden': 'true' }), h('span', { text: 'Donate' })));
}

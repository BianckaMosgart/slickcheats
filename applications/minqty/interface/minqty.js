/**
 * MinQty - minimum purchase quantity (front end)
 *
 * Minimum comes from:
 *  1. the rules set in ACP (Commerce > Quantità minima), matched by product/option name
 *     (window.minqtyRules, printed by the theme hook);
 *  2. otherwise the product title, e.g. "Fivem Ready Fresh (Minimum x10)".
 *
 * When the selected quantity is below the minimum, "Buy now" / "Add to cart" are blocked
 * and a message is shown. If the server blocks the checkout, the customer is sent back here
 * with ?minqty_min=N and the same message is shown.
 */
(function () {
	'use strict';

	var BUY_WORDS = ['buy now', 'add to cart', 'purchase', 'checkout', 'compra', 'aggiungi al carrello'];
	var QTY_LABEL = /^\s*(quantity|quantità|qty)\s*$/i;

	function norm(s) {
		return (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
	}

	function rules() {
		var r = window.minqtyRules;
		if (!r || !r.length) { return []; }
		/* Longest names first, so "Aged Discord Accounts 2024 + Phone Verified" wins over shorter ones */
		return r.slice().filter(function (x) { return x && x.name && x.min > 1; })
			.sort(function (a, b) { return b.name.length - a.name.length; });
	}

	function ruleInText(text) {
		var t = norm(text);
		if (!t) { return 0; }
		var list = rules();
		for (var i = 0; i < list.length; i++) {
			if (t.indexOf(norm(list[i].name)) !== -1) { return list[i].min; }
		}
		return 0;
	}

	/* Text of the currently selected option ("Choose your duration" etc.) */
	function selectedOptionTexts() {
		var texts = [];
		var sel = document.querySelectorAll(
			'input[type="radio"]:checked, [aria-checked="true"], [aria-selected="true"], [aria-pressed="true"], ' +
			'[data-selected="true"], [data-state="checked"], [data-active="true"], .is-selected, .selected, .active, .is-active'
		);
		for (var i = 0; i < sel.length; i++) {
			var el = sel[i];
			if (el.tagName === 'INPUT') {
				var lab = el.closest('label') || (el.id && document.querySelector('label[for="' + el.id + '"]'));
				texts.push(lab ? lab.textContent : (el.parentElement ? el.parentElement.textContent : ''));
			} else {
				texts.push(el.textContent);
			}
		}
		/* Price chip like "EUR · 3 Month+ Aged E-Mail Verified + Phone Verified" */
		var leaves = document.querySelectorAll('span, div, small, p');
		for (var j = 0; j < leaves.length; j++) {
			if (leaves[j].children.length === 0 && /^\s*[A-Z]{3}\s*[·•\-|]\s*\S/.test(leaves[j].textContent)) {
				texts.push(leaves[j].textContent);
			}
		}
		/* Ignore big containers (they hold every option, not just the selected one) */
		return texts.filter(function (t) { return t && norm(t).length < 300; });
	}

	function titleMin() {
		var sources = [];
		var h1 = document.querySelectorAll('h1');
		for (var i = 0; i < h1.length; i++) { sources.push(h1[i].textContent); }
		sources.push(document.title);
		for (var j = 0; j < sources.length; j++) {
			var m = /minimum\s*x?\s*(\d+)/i.exec(sources[j] || '') || /min\.?\s*x\s*(\d+)/i.exec(sources[j] || '');
			if (m) { return parseInt(m[1], 10); }
		}
		return 0;
	}

	function currentMin() {
		/* 1. Selected option matches an ACP rule */
		var texts = selectedOptionTexts();
		for (var i = 0; i < texts.length; i++) {
			var m = ruleInText(texts[i]);
			if (m) { return m; }
		}
		/* 2. Page title matches an ACP rule (single product with no options) */
		var h1 = document.querySelector('h1');
		var hm = h1 ? ruleInText(h1.textContent) : 0;
		if (hm) { return hm; }
		/* 3. "(Minimum xN)" in the title */
		return titleMin();
	}

	/* Finds the quantity: a real input, or the number shown between the - and + buttons */
	function findQtyEl() {
		var input = document.querySelector('input[name*="quantity" i], input[name*="qty" i], input[id*="quantity" i]');
		if (input) { return input; }

		var all = document.querySelectorAll('label, span, div, p, dt, td');
		for (var i = 0; i < all.length; i++) {
			var el = all[i];
			if (el.children.length === 0 && QTY_LABEL.test(el.textContent)) {
				var box = el.parentElement;
				for (var depth = 0; box && depth < 4; depth++, box = box.parentElement) {
					var inp = box.querySelector('input');
					if (inp) { return inp; }
					var leaves = box.querySelectorAll('*');
					for (var k = 0; k < leaves.length; k++) {
						if (leaves[k].children.length === 0 && /^\s*\d+\s*$/.test(leaves[k].textContent)) {
							return leaves[k];
						}
					}
				}
			}
		}
		return null;
	}

	function getQty() {
		var el = findQtyEl();
		if (!el) { return null; }
		var v = parseInt(el.tagName === 'INPUT' ? el.value : el.textContent, 10);
		return isNaN(v) ? null : v;
	}

	function message(min) {
		return 'Minimum amount is ' + min + '. Please select at least ' + min + ' to continue.';
	}

	function toast(text) {
		var old = document.getElementById('minqty-toast');
		if (old) { old.parentNode.removeChild(old); }
		var t = document.createElement('div');
		t.id = 'minqty-toast';
		t.setAttribute('role', 'alert');
		t.textContent = text;
		t.style.cssText = 'position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:2147483647;' +
			'background:#1b1b1b;color:#fff;border:1px solid #e5484d;border-left:6px solid #e5484d;' +
			'padding:14px 20px;border-radius:12px;font:600 15px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;' +
			'box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:90vw;text-align:center;';
		document.body.appendChild(t);
		setTimeout(function () { if (t.parentNode) { t.parentNode.removeChild(t); } }, 5000);
	}

	/* "Minimum amount: N" right under the quantity selector */
	function updateHint() {
		var min = currentMin();
		var hint = document.getElementById('minqty-hint');
		if (min < 2) {
			if (hint) { hint.style.display = 'none'; }
			return;
		}
		var el = findQtyEl();
		if (!el) { return; }
		if (!hint) {
			hint = document.createElement('div');
			hint.id = 'minqty-hint';
			hint.style.cssText = 'margin:6px 0 2px;font:600 13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#f5a524;text-align:right;';
			var row = el;
			for (var i = 0; i < 4 && row.parentElement; i++) {
				row = row.parentElement;
				if (QTY_LABEL.test((row.firstElementChild || {}).textContent || '') || /quantity|quantità|qty/i.test(row.textContent)) {
					if (row.offsetWidth > 150) { break; }
				}
			}
			if (row.parentNode) { row.parentNode.insertBefore(hint, row.nextSibling); }
		}
		hint.style.display = '';
		hint.textContent = 'Minimum amount: ' + min;
	}

	function isBuyControl(target) {
		var el = target && target.closest ? target.closest('a, button, input[type="submit"], [role="button"]') : null;
		if (!el) { return false; }
		var text = (el.textContent || el.value || el.getAttribute('aria-label') || '').toLowerCase();
		for (var i = 0; i < BUY_WORDS.length; i++) {
			if (text.indexOf(BUY_WORDS[i]) !== -1) { return true; }
		}
		return false;
	}

	function blockIfBelow(e) {
		var min = currentMin();
		if (min < 2) { return false; }
		var qty = getQty();
		if (qty !== null && qty < min) {
			e.preventDefault();
			e.stopPropagation();
			e.stopImmediatePropagation();
			toast(message(min));
			return true;
		}
		return false;
	}

	/* Message sent back by the server when it blocked the checkout */
	function serverMessage() {
		try {
			var url = new URL(window.location.href);
			var min = parseInt(url.searchParams.get('minqty_min'), 10);
			if (min > 1) {
				var name = url.searchParams.get('minqty_name');
				toast((name ? name + ': ' : '') + message(min));
				url.searchParams.delete('minqty_min');
				url.searchParams.delete('minqty_name');
				window.history.replaceState(null, '', url.toString());
			}
		} catch (err) { /* old browser: ignore */ }
	}

	function init() {
		serverMessage();
		updateHint();
		setTimeout(updateHint, 800);

		/* Capture phase: runs before the theme's own handlers */
		window.addEventListener('click', function (e) {
			if (isBuyControl(e.target)) {
				blockIfBelow(e);
			} else {
				/* Option or quantity changed: refresh the hint */
				setTimeout(updateHint, 50);
			}
		}, true);
		window.addEventListener('change', function () { setTimeout(updateHint, 50); }, true);
		window.addEventListener('submit', function (e) {
			var btn = e.submitter || (e.target && e.target.querySelector && e.target.querySelector('[type="submit"]'));
			if (btn && isBuyControl(btn)) { blockIfBelow(e); }
		}, true);
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();

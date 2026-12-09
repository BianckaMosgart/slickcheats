(function (bar) { if (!bar) { return; } var jar = ';' + document.cookie.replace(/ /g, ''), now = Date.now() / 1000, items = bar.querySelectorAll('[data-announcement]'), left = [], i, item, ends; for (i = 0; i < items.length; i++) { item = items[i]; ends = Number(item.getAttribute('data-announce-expires')) || 0; if (jar.indexOf(';' + bar.getAttribute('data-announce-prefix') + item.getAttribute('data-announcement') + '=') > -1 || (ends && ends <= now)) { item.parentNode.removeChild(item); } else { left.push(item); } } if (!left.length) { bar.hidden = true; return; } if (left.length < 2) { bar.setAttribute('data-announce-mode', 'single'); } else if (bar.getAttribute('data-announce-mode') === 'rotate' && window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { bar.setAttribute('data-announce-mode', 'stack'); } if (!bar.querySelector('.theme-announce-item.is-active')) { left[0].classList.add('is-active'); } })(document.querySelector('[data-announce]'));
(function () { if (!document.querySelector('.theme-status-page')) { return; } try { if (window.localStorage.getItem('theme-status-layout') !== '2') { window.localStorage.removeItem('theme-status-open'); window.localStorage.setItem('theme-status-layout', '2'); } } catch (err) {} })();
(function () {
	"use strict";
	var row = document.querySelector('.theme-account-tabs');
	if (!row) {
		return;
	}
	var reveal = function (item, edge) {
		var box = row.getBoundingClientRect();
		var spot = item.getBoundingClientRect();
		if (spot.left < box.left + edge || spot.right > box.right - edge) {
			row.scrollLeft += (spot.left + spot.width / 2) - (box.left + box.width / 2);
		}
	};
	var active = row.querySelector('a.active');
	if (active) {
		reveal(active, 20);
	}
	row.addEventListener('focusin', function (event) {
		var item = event.target;
		if (item.matches(':focus-visible')) {
			window.requestAnimationFrame(function () {
				reveal(item, 20);
			});
		}
	});
})();
(function () {
	"use strict";
	if (!document.querySelector('.theme-product-field-options')) {
		return;
	}
	var pressed = null;
	var optional = '.theme-product-field-options input[type="radio"][data-optional]';
	document.addEventListener('pointerdown', function (event) {
		var label = event.target.closest ? event.target.closest('.theme-product-field-options label') : null;
		var input = label ? label.querySelector('input[type="radio"][data-optional]') : null;
		pressed = input && input.checked ? input : null;
	});
	document.addEventListener('click', function (event) {
		if (event.target.matches && event.target.matches(optional) && event.target === pressed) {
			event.target.checked = false;
		}
		if (event.target.matches && event.target.matches('input')) {
			pressed = null;
		}
	});
	document.addEventListener('keydown', function (event) {
		if (event.key === ' ' && event.target.matches && event.target.matches(optional) && event.target.checked) {
			event.preventDefault();
			event.target.checked = false;
		}
	});
})();
(function () {
	"use strict";
	var cart = document.querySelector('[data-controller="nexus.front.store.cartReview"]');
	if (!cart) { return; }
	function send(form) {
		if (form.requestSubmit) { form.requestSubmit(); } else { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }
	}
	cart.addEventListener('click', function (e) {
		var btn = e.target.closest('[data-qty]');
		if (!btn) { return; }
		e.preventDefault();
		var form = btn.closest('form');
		var input = form.querySelector('input[type="number"]');
		var current = parseInt(input.value, 10) || 1;
		var max = parseInt(input.getAttribute('max'), 10) || 0;
		var next = Math.max(1, current + parseInt(btn.getAttribute('data-qty'), 10));
		if (max) { next = Math.min(max, next); }
		if (next === current) { return; }
		input.value = next;
		send(form);
	});
	cart.addEventListener('change', function (e) {
		if (!e.target.matches('.theme-quantity input[type="number"]')) { return; }
		if (!(parseInt(e.target.value, 10) >= 1)) { e.target.value = 1; }
		var max = parseInt(e.target.getAttribute('max'), 10) || 0;
		if (max && parseInt(e.target.value, 10) > max) { e.target.value = max; }
		send(e.target.closest('form'));
	});
})();
(function () {
	"use strict";
	var links = document.querySelectorAll('[data-review-helpful]');
	Array.prototype.forEach.call(links, function (link) {
		link.addEventListener('click', function (event) {
			event.preventDefault();
			if (link.classList.contains('is-voted') || link.classList.contains('is-busy') || link.classList.contains('is-refused')) {
				return;
			}
			link.classList.add('is-busy');
			fetch(link.href, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (response) {
				link.classList.remove('is-busy');
				if (response.ok) {
					var n = link.querySelector('[data-review-helpful-count]');
					n.textContent = String((parseInt(n.textContent, 10) || 0) + 1);
				}
				if (response.ok) {
					link.classList.add('is-voted');
					link.setAttribute('aria-disabled', 'true');
					link.setAttribute('title', link.getAttribute('data-review-done-title'));
					var label = link.querySelector('[data-review-helpful-label]');
					if (label) { label.textContent = link.getAttribute('data-review-done'); }
				} else {
					link.classList.add('is-refused');
					link.setAttribute('aria-disabled', 'true');
				}
			}).catch(function () {
				link.classList.remove('is-busy');
			});
		});
	});
})();
(function () {
	if (window.tcComposerReady || !document.querySelector('[data-composer]')) {
		return;
	}
	window.tcComposerReady = true;
	var allowed = /\.(png|jpe?g|gif|webp|txt|log|pdf)$/i;
	var stores = new WeakMap();
	var setup = function (box) {
		if (stores.has(box)) {
			return stores.get(box);
		}
		var state = { files: [], box: box };
		stores.set(box, state);
		return state;
	};
	var size = function (bytes) {
		return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
	};
	var count = function (box) {
		var area = box.querySelector('[data-composer-text]');
		var out = box.querySelector('[data-composer-count]');
		if (area && out) {
			out.textContent = area.value.length.toLocaleString('en') + ' / ' + parseInt(area.getAttribute('maxlength'), 10).toLocaleString('en');
		}
	};
	var sync = function (state) {
		var box = state.box;
		var input = box.querySelector('[data-composer-input]');
		var transfer = new DataTransfer();
		state.files.forEach(function (file) {
			transfer.items.add(file);
		});
		input.files = transfer.files;
		var list = box.querySelector('[data-composer-list]');
		list.innerHTML = '';
		state.files.forEach(function (file, index) {
			var chip = document.createElement('span');
			chip.className = 'theme-composer-file';
			if (/^image\//.test(file.type)) {
				var img = document.createElement('img');
				img.alt = '';
				img.src = URL.createObjectURL(file);
				chip.appendChild(img);
			}
			var name = document.createElement('span');
			name.textContent = file.name + ' · ' + size(file.size);
			chip.appendChild(name);
			var remove = document.createElement('button');
			remove.type = 'button';
			remove.textContent = '×';
			remove.setAttribute('aria-label', 'Remove');
			remove.addEventListener('click', function () {
				state.files.splice(index, 1);
				sync(state);
			});
			chip.appendChild(remove);
			list.appendChild(chip);
		});
	};
	var add = function (state, incoming) {
		var box = state.box;
		var error = box.querySelector('[data-composer-error]');
		var message = '';
		Array.prototype.forEach.call(incoming, function (file) {
			if (!allowed.test(file.name)) {
				message = box.getAttribute('data-error-type');
			} else if (file.size > parseInt(box.getAttribute('data-max-bytes'), 10)) {
				message = box.getAttribute('data-error-size');
			} else if (state.files.length >= parseInt(box.getAttribute('data-max-files'), 10)) {
				message = box.getAttribute('data-error-count');
			} else {
				state.files.push(file);
			}
		});
		error.textContent = message;
		error.hidden = message === '';
		sync(state);
	};
	document.addEventListener('input', function (e) {
		if (e.target.matches && e.target.matches('[data-composer-text]')) {
			count(e.target.closest('[data-composer]'));
		}
	});
	document.addEventListener('change', function (e) {
		if (!e.target.matches('[data-composer-input]')) {
			return;
		}
		var state = setup(e.target.closest('[data-composer]'));
		var picked = Array.prototype.slice.call(e.target.files);
		add(state, picked.filter(function (file) {
			return state.files.indexOf(file) === -1;
		}));
	});
	document.addEventListener('paste', function (e) {
		var text = e.target.closest && e.target.closest('[data-composer-text]');
		if (!text || !e.clipboardData) {
			return;
		}
		var pasted = [];
		Array.prototype.forEach.call(e.clipboardData.items, function (item) {
			if (item.kind === 'file' && /^image\/(png|jpeg|gif|webp)$/.test(item.type)) {
				var file = item.getAsFile();
				var ext = item.type.split('/')[1].replace('jpeg', 'jpg');
				pasted.push(new File([file], 'screenshot-' + Date.now() + '.' + ext, { type: item.type }));
			}
		});
		if (pasted.length) {
			e.preventDefault();
			add(setup(text.closest('[data-composer]')), pasted);
		}
	});
	var dropBox = function (e) {
		var box = e.target.closest && e.target.closest('[data-composer]');
		return box && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') !== -1 ? box : null;
	};
	document.addEventListener('dragover', function (e) {
		var box = dropBox(e);
		if (box) {
			e.preventDefault();
			box.classList.add('is-drop');
		}
	});
	document.addEventListener('dragleave', function (e) {
		var box = e.target.closest && e.target.closest('[data-composer]');
		if (box && !box.contains(e.relatedTarget)) {
			box.classList.remove('is-drop');
		}
	});
	document.addEventListener('drop', function (e) {
		var box = dropBox(e);
		if (!box) {
			return;
		}
		e.preventDefault();
		box.classList.remove('is-drop');
		add(setup(box), Array.prototype.slice.call(e.dataTransfer.files));
	});
	document.addEventListener('keydown', function (e) {
		var area = e.target.closest && e.target.closest('[data-composer-text]');
		if (!area || e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || !area.form || !area.form.querySelector('.composer-send')) {
			return;
		}
		e.preventDefault();
		area.form.querySelector('.composer-send').click();
	});
	document.addEventListener('click', function (e) {
		var toggle = e.target.closest('[data-composer-emoji]');
		if (toggle) {
			var panel = toggle.closest('[data-composer]').querySelector('[data-composer-panel]');
			panel.hidden = !panel.hidden;
			toggle.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
			return;
		}
		var emoji = e.target.closest('[data-emoji]');
		if (emoji) {
			var box = emoji.closest('[data-composer]');
			var area = box.querySelector('[data-composer-text]');
			var start = area.selectionStart || 0;
			var end = area.selectionEnd || 0;
			var value = emoji.getAttribute('data-emoji');
			area.value = area.value.slice(0, start) + value + area.value.slice(end);
			area.focus();
			area.selectionStart = area.selectionEnd = start + value.length;
			count(box);
		}
	});
	Array.prototype.forEach.call(document.querySelectorAll('[data-composer]'), count);
})();
(function () {
	var form = document.querySelector('[data-ticket-close]');
	var link = document.querySelector('[data-ticket-close-link]');
	if (!form || !link) { return; }
	link.addEventListener('click', function (event) {
		event.preventDefault();
		if (!window.ips || !ips.ui || !ips.ui.alert) { form.submit(); return; }
		ips.ui.alert.show({ type: 'confirm', icon: 'warn', message: ips.getString('generic_confirm'), callbacks: { ok: function () { form.submit(); } } });
	});
})();
(function () {
	var bar = document.querySelector('.theme-header[data-hero]');
	if (bar) {
		var pin = function () {
			bar.classList.toggle('is-scrolled', window.scrollY > 24);
		};
		window.addEventListener('scroll', pin, { passive: true });
		pin();
	}
	var canvas = document.querySelector('[data-hero-canvas]');
	if (!canvas || !canvas.getContext) {
		return;
	}
	var host = canvas.parentElement;
	var section = host.parentElement;
	var context = canvas.getContext('2d');
	if (!context) {
		return;
	}
	var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	var gap = 8;
	var reach = 240;
	var width = 0;
	var height = 0;
	var centre = { x: 0, y: 0 };
	var copy = { x: 0, y: 0, rx: 470, ry: 220 };
	var base = 700;
	var visible = true;
	var frame = 0;
	var started = performance.now();
	var pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, power: 0, target: 0 };
	var ripples = [];
	var rings = [
		{ at: .2, half: 5, power: .6 },
		{ at: .27, half: 30, power: 1 },
		{ at: .37, half: 7, power: .8 },
		{ at: .43, half: 5, power: .6 },
		{ at: .56, half: 26, power: .9 },
		{ at: .67, half: 7, power: .7 },
		{ at: .8, half: 20, power: .7 },
		{ at: .91, half: 6, power: .55 },
		{ at: 1.03, half: 14, power: .5 },
		{ at: 1.14, half: 5, power: .4 }
	];

	function resize() {
		var ratio = Math.min(window.devicePixelRatio || 1, 2);
		width = host.clientWidth;
		height = host.clientHeight;
		canvas.width = Math.round(width * ratio);
		canvas.height = Math.round(height * ratio);
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		var intro = section.querySelector('.theme-hero-intro');
		centre.x = width / 2;
		centre.y = height - 90;
		if (intro) {
			copy.x = width / 2;
			copy.y = intro.offsetTop + intro.offsetHeight / 2;
			copy.rx = Math.min(Math.max(width * .46, 270), 500);
			copy.ry = intro.offsetHeight / 2 + 46;
		}
		base = Math.max(height - 90, 700);
		draw(0, 0);
	}

	function ripple(x, y, now, force) {
		ripples.push({ x: x, y: y, at: now, force: force });
		if (ripples.length > 6) {
			ripples.shift();
		}
	}

	function draw(time, now) {
		context.clearRect(0, 0, width, height);
		var inner = rings[0].at * base - 12;
		var outer = rings[rings.length - 1].at * base + 12;
		var sweep = inner + ((time * 120) % (outer - inner + 340)) - 170;
		var live = [];
		var r;
		for (r = 0; r < ripples.length; r++) {
			var age = (now - ripples[r].at) / 1000;
			if (age < 1.6) {
				live.push({ x: ripples[r].x, y: ripples[r].y, radius: 20 + age * 470, fade: (1 - age / 1.6) * ripples[r].force });
			}
		}
		var limit = Math.min(height, centre.y);
		for (var y = gap / 2; y < limit; y += gap) {
			for (var x = gap / 2; x < width; x += gap) {
				var cx = x - centre.x;
				var cy = y - centre.y;
				var span = Math.sqrt(cx * cx + cy * cy);
				if (span < inner || span > outer) {
					continue;
				}
				var ink = 0;
				var heat = 0;
				for (var k = 0; k < rings.length; k++) {
					var off = Math.abs(span - rings[k].at * base);
					if (off < rings[k].half) {
						var part = (1 - off / rings[k].half) * rings[k].power;
						if (part > ink) {
							ink = part;
							var wave = 1 - Math.abs(rings[k].at * base - sweep) / 130;
							heat = wave > 0 ? wave * .55 : 0;
						}
					}
				}
				if (ink < .04) {
					continue;
				}
				var tx = (x - copy.x) / copy.rx;
				var ty = (y - copy.y) / copy.ry;
				var clear = Math.min(1, Math.sqrt(tx * tx + ty * ty));
				var climb = Math.min(1, Math.max(0, (span - inner) / (outer - inner)));
				var lift = Math.min(1, (centre.y - y) / 170);
				var alpha = ink * .62 * lift * lift * (.14 + .86 * Math.pow(1 - climb, 1.4)) * (.05 + .95 * clear * clear * clear);
				var px = x;
				var py = y;
				var dx = x - pointer.x;
				var dy = y - pointer.y;
				var distance = Math.sqrt(dx * dx + dy * dy);
				var near = Math.max(0, 1 - distance / reach) * pointer.power;
				near *= near;
				if (near > .001) {
					var push = near * 10 / (distance + 1);
					px += dx * push;
					py += dy * push;
					if (near > heat) {
						heat = near;
					}
				}
				for (r = 0; r < live.length; r++) {
					var rx = x - live[r].x;
					var ry = y - live[r].y;
					var far = Math.sqrt(rx * rx + ry * ry);
					var ring = 1 - Math.abs(far - live[r].radius) / 42;
					if (ring > 0) {
						ring *= live[r].fade;
						px += rx / (far + 1) * ring * 9;
						py += ry / (far + 1) * ring * 9;
						if (ring > heat) {
							heat = ring;
						}
					}
				}
				alpha = Math.min(1, alpha * (1 + heat * 2.2) + heat * ink * .3 * clear);
				if (alpha < .02) {
					continue;
				}
				if (heat > .05) {
					context.fillStyle = 'rgba(' + Math.round(175 - heat * 98) + ',' + Math.round(205 - heat * 42) + ',' + Math.round(240 + heat * 15) + ',' + alpha.toFixed(3) + ')';
					context.beginPath();
					context.arc(px, py, 1 + heat * 1.1, 0, 6.2832);
					context.fill();
				} else {
					context.fillStyle = 'rgba(148,188,242,' + alpha.toFixed(3) + ')';
					context.fillRect(px - 1, py - 1, 2, 2);
				}
			}
		}
	}

	function tick(now) {
		pointer.x += (pointer.tx - pointer.x) * .16;
		pointer.y += (pointer.ty - pointer.y) * .16;
		pointer.power += (pointer.target - pointer.power) * .08;
		draw((now - started) / 1000, now);
		frame = visible ? window.requestAnimationFrame(tick) : 0;
	}

	window.addEventListener('resize', resize);
	window.addEventListener('load', resize);
	resize();
	if (still) {
		return;
	}
	section.addEventListener('pointermove', function (event) {
		if (event.pointerType === 'touch') {
			return;
		}
		var box = host.getBoundingClientRect();
		pointer.tx = event.clientX - box.left;
		pointer.ty = event.clientY - box.top;
		if (pointer.power < .02) {
			pointer.x = pointer.tx;
			pointer.y = pointer.ty;
		}
		pointer.target = 1;
	});
	section.addEventListener('pointerdown', function (event) {
		var box = host.getBoundingClientRect();
		ripple(event.clientX - box.left, event.clientY - box.top, performance.now(), 1);
	});
	section.addEventListener('pointerleave', function () {
		pointer.target = 0;
	});

	var particles = document.createElement('canvas');
	particles.className = 'theme-hero-particles';
	particles.setAttribute('aria-hidden', 'true');
	section.appendChild(particles);
	var paint = particles.getContext('2d');
	if (!paint) {
		section.removeChild(particles);
		return;
	}
	var dots = [];
	var fieldWidth = 0;
	var fieldHeight = 0;
	var last = performance.now();
	var rising = false;

	function seed(dot, fresh) {
		var spread = Math.random() < .55 ? (Math.random() + Math.random() + Math.random()) / 3 : Math.random();
		dot.x = spread * fieldWidth;
		dot.y = fresh ? fieldHeight + Math.random() * 20 : Math.random() * fieldHeight;
		dot.rise = 12 + Math.random() * 30;
		dot.sway = (Math.random() - .5) * 16;
		dot.size = .35 + Math.random() * Math.random() * .9;
		dot.glow = .3 + Math.random() * .7;
		dot.beat = Math.random() * 6.28;
		dot.blink = .6 + Math.random() * 1.8;
	}

	function fit() {
		var ratio = Math.min(window.devicePixelRatio || 1, 2);
		fieldWidth = particles.clientWidth;
		fieldHeight = particles.clientHeight;
		particles.width = Math.round(fieldWidth * ratio);
		particles.height = Math.round(fieldHeight * ratio);
		paint.setTransform(ratio, 0, 0, ratio, 0, 0);
		var wanted = Math.round(Math.min(380, fieldWidth / 4.4));
		while (dots.length < wanted) {
			var dot = {};
			seed(dot, false);
			dots.push(dot);
		}
		dots.length = wanted;
	}

	function rise(now) {
		var step = Math.min(.05, (now - last) / 1000);
		last = now;
		paint.clearRect(0, 0, fieldWidth, fieldHeight);
		for (var d = 0; d < dots.length; d++) {
			var dot = dots[d];
			dot.y -= dot.rise * step;
			dot.x += Math.sin(now / 1400 + dot.beat) * dot.sway * step;
			if (dot.y < -6) {
				seed(dot, true);
			}
			var life = Math.max(0, dot.y / fieldHeight);
			var twinkle = .65 + .35 * Math.sin(now / 1000 * dot.blink + dot.beat);
			paint.fillStyle = 'rgba(77,163,255,' + (dot.glow * Math.pow(life, 1.15) * twinkle).toFixed(3) + ')';
			paint.beginPath();
			paint.arc(dot.x, dot.y, dot.size, 0, 6.2832);
			paint.fill();
		}
		if (visible) {
			window.requestAnimationFrame(rise);
		} else {
			rising = false;
		}
	}

	window.addEventListener('resize', fit);
	fit();
	if ('IntersectionObserver' in window) {
		new IntersectionObserver(function (entries) {
			visible = entries[0].isIntersecting;
			if (visible && !frame) {
				frame = window.requestAnimationFrame(tick);
			}
			if (visible && !rising) {
				rising = true;
				last = performance.now();
				window.requestAnimationFrame(rise);
			}
		}).observe(section);
	} else {
		rising = true;
		window.requestAnimationFrame(rise);
	}
	frame = window.requestAnimationFrame(tick);
}());
(function () {
	var stage = document.querySelector('[data-reviews]');
	if (!stage) { return; }
	var quotes = Array.prototype.slice.call(stage.querySelectorAll('[data-review]'));
	var people = Array.prototype.slice.call(stage.querySelectorAll('[data-review-pick]'));
	if (quotes.length < 2 || people.length !== quotes.length) { return; }
	var current = 0;

	function show(index) {
		current = (index + quotes.length) % quotes.length;
		quotes.forEach(function (quote, at) {
			quote.classList.toggle('is-active', at === current);
			if (at === current) { quote.removeAttribute('aria-hidden'); } else { quote.setAttribute('aria-hidden', 'true'); }
		});
		people.forEach(function (person, at) {
			person.classList.toggle('is-active', at === current);
			person.setAttribute('aria-pressed', String(at === current));
		});
	}

	people.forEach(function (person, at) {
		person.addEventListener('click', function () {
			stage.classList.remove('is-playing');
			show(at);
		});
	});

	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }

	stage.addEventListener('animationend', function (event) {
		if (event.animationName === 'review-progress' && stage.classList.contains('is-playing')) { show(current + 1); }
	});

	if (!window.IntersectionObserver) { stage.classList.add('is-playing'); return; }
	var watcher = new window.IntersectionObserver(function (entries) {
		if (!entries[0].isIntersecting) { return; }
		stage.classList.add('is-playing');
		watcher.disconnect();
	}, { threshold: 0.4 });
	watcher.observe(stage);
})();
(function () {
	var footer = document.querySelector('[data-footer]');
	var mark = footer ? footer.querySelector('.theme-footer-signature') : null;
	if (!mark || !window.requestAnimationFrame || !window.IntersectionObserver) { return; }
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }

	var pass = 11000;
	var from = -0.3;
	var span = 1.6;
	var x = from, y = 0.6, goalX = from, goalY = 0.6;
	var pointer = false, running = false, frame = 0, origin = 0;

	function draw(time) {
		if (!pointer) {
			goalX = from + (((time - origin) % pass) / pass) * span;
			goalY = 0.6;
		}
		var pull = pointer ? 0.16 : 0.08;
		x += (goalX - x) * pull;
		y += (goalY - y) * pull;
		mark.style.setProperty('--theme-light-x', (x * 100).toFixed(2) + '%');
		mark.style.setProperty('--theme-light-y', (y * 100).toFixed(2) + '%');
		frame = window.requestAnimationFrame(draw);
	}

	footer.addEventListener('pointermove', function (event) {
		if (event.pointerType === 'touch') { return; }
		var box = mark.getBoundingClientRect();
		if (!box.width || !box.height) { return; }
		goalX = (event.clientX - box.left) / box.width;
		goalY = (event.clientY - box.top) / box.height;
		pointer = true;
	});

	footer.addEventListener('pointerleave', function () {
		if (!pointer) { return; }
		pointer = false;
		origin = window.performance.now() - ((Math.min(Math.max(x, from), from + span) - from) / span) * pass;
	});

	new window.IntersectionObserver(function (entries) {
		var visible = entries[0].isIntersecting;
		if (visible && !running) {
			running = true;
			origin = window.performance.now();
			frame = window.requestAnimationFrame(draw);
		} else if (!visible && running) {
			running = false;
			window.cancelAnimationFrame(frame);
		}
	}).observe(footer);
})();
(function () {
	"use strict";
	var $ = function (sel, root) { return (root || document).querySelector(sel); };
	var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
	var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
	var isOk = function (v) { return v === true || v === 1 || v === '1' || v === 'true'; };

	var openPanel = null;
	var openToggle = null;
	var backdrop = function (on) {
		var layer = $('[data-nav-backdrop]');
		if (layer) { layer.classList.toggle('is-open', !!on); }
	};
	var closePanel = function () {
		if (!openPanel) { return; }
		openPanel.classList.remove('is-open');
		openPanel.setAttribute('aria-hidden', 'true');
		openPanel.setAttribute('inert', '');
		if (openToggle) { openToggle.setAttribute('aria-expanded', 'false'); }
		openPanel = null;
		openToggle = null;
		backdrop(false);
		if (typeof resetNavHighlight === 'function') { resetNavHighlight(); }
	};
	var fitPanel = function (panel) {
		if (!panel || !panel.offsetParent) { return; }
		var top = panel.offsetParent.getBoundingClientRect().top + panel.offsetTop;
		panel.style.setProperty('--theme-panel-room', Math.max(200, Math.floor(window.innerHeight - top - 12)) + 'px');
	};
	var refitPanel = function () { if (openPanel) { fitPanel(openPanel); } };
	window.addEventListener('resize', refitPanel, { passive: true });
	window.addEventListener('scroll', refitPanel, { passive: true });
	$$('[data-header-toggle]').forEach(function (btn) {
		var panel = document.getElementById(btn.getAttribute('aria-controls'));
		if (!panel) { return; }
		btn.addEventListener('click', function (e) {
			e.preventDefault();
			if (openPanel === panel) { closePanel(); return; }
			closePanel();
			fitPanel(panel);
			panel.classList.add('is-open');
			panel.setAttribute('aria-hidden', 'false');
			panel.removeAttribute('inert');
			btn.setAttribute('aria-expanded', 'true');
			openPanel = panel;
			openToggle = btn;
			backdrop(panel.id === 'theme-games-megamenu');
			if (typeof resetNavHighlight === 'function') { resetNavHighlight(); }
		});
	});
	document.addEventListener('click', function (e) {
		if (openPanel && !openPanel.contains(e.target) && (!openToggle || !openToggle.contains(e.target))) { closePanel(); }
	});
	document.addEventListener('keydown', function (e) {
		if (e.key === 'Escape' && openPanel) {
			var returnTo = openToggle;
			closePanel();
			if (returnTo) { returnTo.focus(); }
		}
	});
	var siteHeader = $('.theme-header');
	if (siteHeader && 'MutationObserver' in window) {
		var placeFlash = function (box) {
			var top = box.classList.contains('ipsFlashMsg_top') ? Math.max(20, Math.round(siteHeader.getBoundingClientRect().bottom + 12)) + 'px' : '';
			if (box.style.top !== top) { box.style.top = top; }
		};
		var watchFlash = function (box) {
			placeFlash(box);
			new MutationObserver(function () { placeFlash(box); }).observe(box, { attributes: true, attributeFilter: ['class', 'style'] });
		};
		if (document.getElementById('elFlashMessage')) {
			watchFlash(document.getElementById('elFlashMessage'));
		} else {
			var flashWait = new MutationObserver(function () {
				var box = document.getElementById('elFlashMessage');
				if (box) { flashWait.disconnect(); watchFlash(box); }
			});
			flashWait.observe(document.body, { childList: true });
		}
	}
	var panelFocusables = function (root) {
		return $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root).filter(function (el) { return el.getClientRects().length > 0; });
	};
	document.addEventListener('keydown', function (e) {
		if (e.key !== 'Tab' || !openPanel || !openToggle) { return; }
		var items = panelFocusables(openPanel);
		if (!items.length) { return; }
		var active = document.activeElement;
		if (!e.shiftKey && active === openToggle) { e.preventDefault(); items[0].focus(); return; }
		if (e.shiftKey && active === items[0]) { e.preventDefault(); openToggle.focus(); return; }
		if (!e.shiftKey && active === items[items.length - 1]) {
			var panel = openPanel;
			var rest = panelFocusables(document).filter(function (el) { return !panel.contains(el); });
			var next = rest[rest.indexOf(openToggle) + 1];
			if (next) { e.preventDefault(); closePanel(); next.focus(); }
		}
	});
	document.addEventListener('focusin', function (e) {
		if (openPanel && !openPanel.contains(e.target) && (!openToggle || !openToggle.contains(e.target))) { closePanel(); }
	});

	var dialogFor = { menu: 'mobile-menu', search: 'theme-search-dialog', bag: 'theme-bag-dialog', 'error-details': 'theme-error-details' };
	var closeDialogs = function () {
		$$('dialog[open]').forEach(function (d) { d.close(); });
		document.body.classList.remove('locked');
	};
	$$('[data-action]').forEach(function (btn) {
		var id = dialogFor[btn.getAttribute('data-action')];
		if (!id) { return; }
		btn.addEventListener('click', function (e) {
			e.preventDefault();
			var dialog = document.getElementById(id);
			if (!dialog || !dialog.showModal) { return; }
			closePanel();
			closeDialogs();
			dialog.showModal();
			document.body.classList.add('locked');
			btn.setAttribute('aria-expanded', 'true');
			var field = $('input[type="search"], input[type="text"]', dialog);
			if (field) { window.setTimeout(function () { field.focus(); }, 60); }
		});
	});
	$$('dialog').forEach(function (dialog) {
		dialog.addEventListener('close', function () {
			document.body.classList.remove('locked');
			$$('[data-action][aria-expanded="true"]').forEach(function (btn) { btn.setAttribute('aria-expanded', 'false'); });
			var movie = $('video', dialog);
			if (movie && dialog.id === 'theme-video-dialog') {
				movie.pause();
				dialog.innerHTML = '';
			}
		});
		dialog.addEventListener('click', function (e) {
			var closer = e.target.closest ? e.target.closest('[data-dialog-close]') : null;
			if (closer) { dialog.close(); return; }
			if (e.target !== dialog) { return; }
			var box = dialog.getBoundingClientRect();
			if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) { dialog.close(); }
		});
	});

	var revealDeferred = function (root) {
		if (!root) { return; }
		$$('img[data-defer-src]', root).forEach(function (img) {
			var set = img.getAttribute('data-defer-srcset');
			if (set) { img.setAttribute('srcset', set); img.removeAttribute('data-defer-srcset'); }
			img.setAttribute('src', img.getAttribute('data-defer-src'));
			img.removeAttribute('data-defer-src');
		});
	};
	$$('[data-header-toggle], [data-action]').forEach(function (trigger) {
		var target = document.getElementById(trigger.getAttribute('aria-controls') || dialogFor[trigger.getAttribute('data-action')] || '');
		if (!target || !$('img[data-defer-src]', target)) { return; }
		var reveal = function () { revealDeferred(target); };
		['pointerenter', 'focus', 'touchstart', 'click'].forEach(function (type) { trigger.addEventListener(type, reveal, { once: true, passive: true }); });
	});

	var mainNav = $('.theme-main-nav');
	var moveNavHighlight = function (target) {
		if (!mainNav || !target) { return; }
		mainNav.style.setProperty('--theme-nav-left', target.offsetLeft + 'px');
		mainNav.style.setProperty('--theme-nav-width', target.offsetWidth + 'px');
		mainNav.classList.add('has-highlight');
	};
	var navEntry = function (node) {
		var target = node && node.closest ? node.closest('.theme-nav-link') : null;
		return target && target.parentElement === mainNav && !target.hidden ? target : null;
	};
	var resetNavHighlight = function () {
		if (!mainNav) { return; }
		var focused = mainNav.contains(document.activeElement) ? navEntry(document.activeElement) : null;
		var active = $(':scope > .theme-nav-link:hover:not([hidden])', mainNav) || $(':scope > [aria-expanded="true"]:not([hidden])', mainNav) || focused || $(':scope > [aria-current="page"]:not([hidden]), :scope > .is-current:not([hidden])', mainNav);
		if (active) { moveNavHighlight(active); } else { mainNav.classList.remove('has-highlight'); }
	};
	if (mainNav) {
		mainNav.addEventListener('pointerover', function (e) { var target = navEntry(e.target); if (target) { moveNavHighlight(target); } });
		mainNav.addEventListener('pointerleave', resetNavHighlight);
		mainNav.addEventListener('focusin', function (e) { var target = navEntry(e.target); if (target) { moveNavHighlight(target); } });
		mainNav.addEventListener('focusout', function () { window.requestAnimationFrame(resetNavHighlight); });
		window.addEventListener('resize', resetNavHighlight, { passive: true });
		resetNavHighlight();
	}

	var navMoreTrigger = mainNav ? $(':scope > [data-nav-more]', mainNav) : null;
	if (navMoreTrigger) {
		var navMoreList = $('[data-nav-more-list]', mainNav);
		var navMorePanel = document.getElementById(navMoreTrigger.getAttribute('aria-controls'));
		var siteHeader = mainNav.closest('.theme-header');
		var headerRow = mainNav.parentElement;
		var brandGroup = $('.theme-brand-group', headerRow);
		var userBar = $('.theme-header-actions', headerRow);
		var navItems = $$(':scope > [data-nav-key]', mainNav);
		var tablet = matchMedia('(max-width: 979px)');
		var renameIds = function (holder) {
			var html = holder.innerHTML;
			$$('[id]', holder).forEach(function (node) {
				html = html.split('id="' + node.id + '"').join('id="' + node.id + '-more"').split('url(#' + node.id + ')').join('url(#' + node.id + '-more)');
			});
			holder.innerHTML = html;
			return holder;
		};
		var moreEntry = function (item) {
			if (item.hasAttribute('data-nav-drop')) {
				var group = document.createDocumentFragment();
				var heading = document.createElement('span');
				heading.className = 'theme-nav-drop-heading theme-nav-more-heading';
				heading.textContent = ($('.theme-nav-label', item) || item).textContent.trim();
				group.appendChild(heading);
				var source = document.getElementById(item.getAttribute('aria-controls'));
				$$('.theme-nav-drop-list > *', source).forEach(function (child) {
					group.appendChild(renameIds(child.cloneNode(true)));
				});
				return group;
			}
			var link = item.tagName === 'A';
			var entry = document.createElement(link ? 'a' : 'button');
			entry.className = 'theme-nav-link theme-nav-more-item';
			['theme-nav-gold', 'theme-nav-brand', 'is-current'].forEach(function (name) {
				if (item.classList.contains(name)) { entry.classList.add(name); }
			});
			if (link) {
				entry.href = item.getAttribute('href');
				if (item.target) { entry.target = item.target; entry.rel = item.rel; }
				if (item.classList.contains('is-current')) { entry.setAttribute('aria-current', 'page'); }
			} else {
				entry.type = 'button';
				entry.addEventListener('click', function () {
					navMoreTrigger.click();
					item.click();
				});
			}
			var symbol = $('.theme-nav-symbol', item);
			if (symbol) { entry.appendChild(renameIds(symbol.cloneNode(true))); }
			var label = document.createElement('span');
			label.className = 'theme-nav-label';
			label.textContent = ($('.theme-nav-label', item) || item).textContent.trim();
			entry.appendChild(label);
			var external = $('.theme-nav-external', item);
			if (external) { entry.appendChild(external.cloneNode(true)); }
			return entry;
		};
		var roomForNav = function () {
			var style = getComputedStyle(headerRow);
			var gap = parseFloat(style.columnGap) || 0;
			return headerRow.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - brandGroup.offsetWidth - userBar.offsetWidth - gap * 2 - 2;
		};
		var placeMorePanel = function () {
			if (!navMorePanel) { return; }
			var rtl = getComputedStyle(mainNav).direction === 'rtl';
			var start = rtl ? mainNav.clientWidth - navMoreTrigger.offsetLeft - navMoreTrigger.offsetWidth : navMoreTrigger.offsetLeft;
			navMorePanel.style.setProperty('--theme-more-start', Math.max(0, start) + 'px');
		};
		$$(':scope > [data-nav-drop]', mainNav).forEach(function (button) {
			var panel = document.getElementById(button.getAttribute('aria-controls'));
			if (!panel) { return; }
			button.addEventListener('click', function () {
				var rtl = getComputedStyle(mainNav).direction === 'rtl';
				var start = rtl ? mainNav.clientWidth - button.offsetLeft - button.offsetWidth : button.offsetLeft;
				panel.style.setProperty('--theme-more-start', Math.max(0, Math.min(start, mainNav.clientWidth - panel.offsetWidth)) + 'px');
			});
		});
		var fitting = false;
		var fitNav = function () {
			if (fitting) { return; }
			fitting = true;
			if (navMorePanel && navMorePanel.classList.contains('is-open')) { navMoreTrigger.click(); }
			navItems.forEach(function (item) { item.hidden = false; });
			navMoreTrigger.hidden = true;
			navMoreTrigger.classList.remove('is-current');
			navMoreList.innerHTML = '';
			siteHeader.classList.remove('is-tight');
			if (!tablet.matches) {
				var gap = parseFloat(getComputedStyle(mainNav).columnGap) || 0;
				var widths = navItems.map(function (item) { return item.offsetWidth; });
				var total = widths.reduce(function (sum, width) { return sum + width + gap; }, -gap);
				var room = roomForNav();
				if (total > room) {
					navMoreTrigger.hidden = false;
					var reserve = navMoreTrigger.offsetWidth + gap;
					var moved = [];
					var collapse = function (respectPinned) {
						for (var i = navItems.length - 1; i >= 0 && total + reserve > room; i--) {
							if (moved.indexOf(navItems[i]) !== -1 || (respectPinned && navItems[i].hasAttribute('data-nav-pinned'))) { continue; }
							total -= widths[i] + gap;
							moved.push(navItems[i]);
						}
					};
					collapse(true);
					if (total + reserve > room) {
						siteHeader.classList.add('is-tight');
						room = roomForNav();
						collapse(true);
					}
					if (total + reserve > room) { collapse(false); }
					moved.sort(function (a, b) { return navItems.indexOf(a) - navItems.indexOf(b); });
					moved.forEach(function (item) {
						item.hidden = true;
						navMoreList.appendChild(moreEntry(item));
						if (item.classList.contains('is-current')) { navMoreTrigger.classList.add('is-current'); }
					});
					if (!moved.length) { navMoreTrigger.hidden = true; }
					placeMorePanel();
				}
			}
			resetNavHighlight();
			fitting = false;
		};
		var fitQueued = false;
		var queueFit = function () {
			if (fitQueued) { return; }
			fitQueued = true;
			window.requestAnimationFrame(function () { fitQueued = false; fitNav(); });
		};
		if ('ResizeObserver' in window) {
			var navWatch = new ResizeObserver(queueFit);
			navWatch.observe(headerRow);
			if (brandGroup) { navWatch.observe(brandGroup); }
		} else {
			window.addEventListener('resize', queueFit, { passive: true });
		}
		if (tablet.addEventListener) { tablet.addEventListener('change', queueFit); }
		if (document.fonts && document.fonts.ready) { document.fonts.ready.then(queueFit); }
		fitNav();
	}

	if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
		$$('[data-shortcut-title]').forEach(function (button) { button.title = button.title.replace('Ctrl K', '⌘ K'); });
	}
	document.addEventListener('keydown', function (e) {
		if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key !== 'k' && e.key !== 'K')) { return; }
		if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) { return; }
		var searchTrigger = $('.theme-header [data-action="search"]');
		if (!searchTrigger || document.querySelector('dialog[open]')) { return; }
		e.preventDefault();
		searchTrigger.click();
	});

	var mobileMenu = document.getElementById('mobile-menu');
	if (mobileMenu) {
		var mobileMain = $('[data-mobile-main]', mobileMenu);
		var mobileGames = $('[data-mobile-games]', mobileMenu);
		var showGames = function (on) {
			if (!mobileMain || !mobileGames) { return; }
			mobileMain.hidden = on;
			mobileGames.hidden = !on;
			if (on) {
				var field = $('#theme-mobile-game-search', mobileGames);
				if (field) { field.focus(); }
			}
		};
		mobileMenu.addEventListener('click', function (e) {
			if (e.target.closest('[data-mobile-games-open]')) { showGames(true); return; }
			if (e.target.closest('[data-mobile-back]')) {
				showGames(false);
				var gamesEntry = $('[data-mobile-games-open]', mobileMenu);
				if (gamesEntry) { gamesEntry.focus(); }
			}
		});
		mobileMenu.addEventListener('close', function () { showGames(false); });
		var gameFilter = $('#theme-mobile-game-search', mobileMenu);
		if (gameFilter) {
			gameFilter.addEventListener('input', function () {
				var q = gameFilter.value.trim().toLowerCase();
				var shown = 0;
				$$('[data-mobile-game]', mobileMenu).forEach(function (row) {
					var hit = !q || row.getAttribute('data-mobile-game').indexOf(q) !== -1;
					row.hidden = !hit;
					if (hit) { shown++; }
				});
				var empty = $('.theme-mobile-games-empty', mobileMenu);
				if (empty) { empty.hidden = shown > 0; }
				var count = $('#mobile-games-count', mobileMenu);
				if (count) { count.textContent = String(shown); }
			});
		}
	}

	var searchDialog = document.getElementById('theme-search-dialog');
	var searchIndex = null;
	var searchIndexUrl = searchDialog ? searchDialog.getAttribute('data-search-index-url') : '';
	if (searchDialog && !searchIndexUrl) {
		var indexNode = $('[data-search-index]', searchDialog);
		try { searchIndex = indexNode ? JSON.parse(indexNode.textContent) : null; } catch (err) { searchIndex = null; }
	}
	if (searchDialog && (searchIndex || searchIndexUrl)) {
		var searchBox = $('#theme-search-results', searchDialog);
		var searchInput = $('#global-search', searchDialog);
		var searchCount = $('#search-result-count', searchDialog);
		var clearBtn = $('#search-clear', searchDialog);
		var labels = searchIndex ? (searchIndex.labels || {}) : {};
		var searchLoading = null;
		var loadSearchIndex = function () {
			if (searchIndex) { return Promise.resolve(searchIndex); }
			if (!searchLoading) {
				searchDialog.classList.add('is-loading');
				searchLoading = fetch(searchIndexUrl, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
					.then(function (r) { if (!r.ok) { throw new Error(String(r.status)); } return r.json(); })
					.then(function (data) { searchIndex = data || {}; labels = searchIndex.labels || {}; searchDialog.classList.remove('is-loading'); return searchIndex; })
					.catch(function (err) { searchLoading = null; searchDialog.classList.remove('is-loading'); throw err; });
			}
			return searchLoading;
		};
		$$('[data-action="search"]').forEach(function (btn) {
			['pointerenter', 'focus', 'touchstart'].forEach(function (type) { btn.addEventListener(type, function () { loadSearchIndex().catch(function () {}); }, { once: true, passive: true }); });
		});
		if (searchInput) { searchInput.addEventListener('focus', function () { loadSearchIndex().catch(function () {}); }); }
		var escapeHtml = function (value) {
			return String(value).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; });
		};
		var arrowSvg = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>';
		var searchSvg = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
		var hitHtml = function (row, isGame) {
			var art = row.i ? '<img src="' + escapeHtml(row.i) + '" alt="" loading="lazy">' : '';
			var state = !isGame && row.o ? (labels[row.o] || '') : '';
			var end = isGame ? arrowSvg : (state ? '<small class="theme-soldout-tag">' + escapeHtml(state) + '</small>' + (row.p ? '<strong>' + escapeHtml(row.p) + '</strong>' : '') : (row.p ? '<small>' + escapeHtml(labels.from || 'From') + '</small><strong>' + escapeHtml(row.p) + '</strong>' : arrowSvg));
			return '<a class="search-hit ' + (isGame ? 'search-game-hit' : 'search-product-hit') + '" href="' + escapeHtml(row.u) + '">' +
				'<span class="search-hit-art' + (!isGame && row.h ? ' is-hardware' : '') + '">' + art + '</span>' +
				'<span class="search-hit-copy"><strong>' + escapeHtml(row.n) + '</strong><small>' + escapeHtml(isGame ? (labels.collection || '') : (row.k || '')) + (!isGame && row.t && row.l ? '<span class="theme-status-pill is-sm tone-' + String(row.t).replace(/[^a-z0-9_-]/g, '') + '"><i aria-hidden="true"></i>' + escapeHtml(row.l) + '</span>' : '') + '</small></span>' +
				'<span class="search-hit-end">' + end + '</span></a>';
		};
		var groupHtml = function (title, sub, rows, isGame) {
			return '<section class="search-group"><div class="search-group-heading"><h3>' + escapeHtml(title) + '</h3><span>' + escapeHtml(sub) + '</span></div><div class="search-hit-grid">' +
				rows.map(function (row) { return hitHtml(row, isGame); }).join('') + '</div></section>';
		};
		var pluralWord = function (template, n) {
			var match = /\{#([^}]*)\}/.exec(template || '');
			if (!match) { return (template || '').replace('%s', n); }
			var one = /\[1:([^\]]*)\]/.exec(match[1]);
			var any = /\[\?:([^\]]*)\]/.exec(match[1]);
			var word = (n === 1 && one) ? one[1] : (any ? any[1] : (one ? one[1] : ''));
			return template.replace(match[0], n + ' ' + word).trim();
		};
		var runSearch = function () {
			if (!searchIndex) {
				loadSearchIndex().then(runSearch).catch(function () {
					searchBox.innerHTML = '<div class="search-no-results"><span>' + searchSvg + '</span><h3>' + escapeHtml(searchDialog.getAttribute('data-search-error') || '') + '</h3><button type="button" data-search-retry>' + escapeHtml(searchDialog.getAttribute('data-search-retry') || '') + ' ' + arrowSvg + '</button></div>';
					if (searchCount) { searchCount.textContent = ''; }
				});
				return;
			}
			var q = (searchInput.value || '').trim().toLowerCase();
			var games = searchIndex.games || [];
			var products = searchIndex.products || [];
			if (clearBtn) { clearBtn.hidden = !q; }
			if (!q) {
				var hardware = products.filter(function (p) { return p.h; });
				searchBox.innerHTML = groupHtml(labels.find || 'Find your game', labels.popular || '', games.slice(0, 6), true) +
					(hardware.length ? groupHtml(labels.hardware || 'Hardware', labels.bundles || '', hardware.slice(0, 2), false) : '');
				if (searchCount) { searchCount.textContent = labels.any || ''; }
				searchBox.scrollTop = 0;
				return;
			}
			var wordStart = function (hay) { var at = hay.indexOf(q); while (at !== -1) { if (at === 0 || !/[a-z0-9]/.test(hay.charAt(at - 1))) { return true; } at = hay.indexOf(q, at + 1); } return false; };
			var initials = function (name) { var words = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); return words.length > 2 ? words.map(function (w) { return w.charAt(0); }).join('') : ''; };
			var hitGames = games.filter(function (g) { return wordStart((g.s || g.n.toLowerCase()) + ' ' + initials(g.n)); });
			var hitProducts = products.filter(function (p) { return wordStart((p.n + ' ' + (p.k || '') + ' ' + (p.s || '')).toLowerCase()); });
			var total = hitGames.length + hitProducts.length;
			if (!total) {
				searchBox.innerHTML = '<div class="search-no-results"><span>' + searchSvg + '</span><h3>' + escapeHtml(labels.noresults || '') + ' “' + escapeHtml(searchInput.value.trim()) + '”</h3><p>' + escapeHtml(labels.try || '') + '</p><button data-search-clear>' + escapeHtml(labels.clear || '') + ' ' + arrowSvg + '</button></div>';
			} else {
				searchBox.innerHTML = (hitGames.length ? groupHtml(labels.games || 'Games', pluralWord(labels.found, hitGames.length), hitGames, true) : '') +
					(hitProducts.length ? groupHtml(labels.products || 'Products', pluralWord(labels.found, hitProducts.length), hitProducts, false) : '');
			}
			if (searchCount) { searchCount.textContent = pluralWord(labels.count, total); }
			searchBox.scrollTop = 0;
		};
		searchInput.addEventListener('input', runSearch);
		searchInput.addEventListener('keydown', function (e) {
			if (e.key === 'Escape' && searchDialog.open) { e.preventDefault(); searchDialog.close(); }
		});
		searchDialog.addEventListener('click', function (e) {
			if (e.target.closest('[data-search-clear]')) { searchInput.value = ''; runSearch(); searchInput.focus(); }
			if (e.target.closest('[data-search-retry]')) { runSearch(); searchInput.focus(); }
		});
		searchDialog.addEventListener('keydown', function (e) {
			if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') { return; }
			var hits = $$('.search-hit', searchBox);
			if (!hits.length) { return; }
			e.preventDefault();
			var at = hits.indexOf(document.activeElement);
			var next = e.key === 'ArrowDown' ? Math.min(hits.length - 1, at + 1) : (at <= 0 ? -1 : at - 1);
			if (next === -1) { searchInput.focus(); return; }
			hits[next].focus();
		});
		var searchOpeners = $$('[data-action="search"]');
		searchOpeners.forEach(function (btn) { btn.addEventListener('click', function () { runSearch(); }); });
	}

	var bagDialog = document.getElementById('theme-bag-dialog');
	if (bagDialog) {
		var bagBusy = false;
		var fillBag = function (html, focus) {
			if (typeof html !== 'string' || html.trim() === '') { return false; }
			var fresh = document.createElement('template');
			fresh.innerHTML = html;
			var head = fresh.content ? fresh.content.firstElementChild : null;
			if (!head || !head.classList.contains('theme-cart-head')) { return false; }
			if (fresh.innerHTML.trim() !== bagDialog.innerHTML.trim()) { bagDialog.innerHTML = fresh.innerHTML; }
			var freshCount = 0;
			$$('.theme-cart-line output', bagDialog).forEach(function (out) { freshCount += parseInt(out.textContent, 10) || 0; });
			$$('[data-cart-count]').forEach(function (badge) {
				badge.textContent = freshCount ? String(freshCount) : '';
				badge.hidden = !freshCount;
			});
			if (focus) {
				var target = $('[data-qty="' + focus.id + '"][data-delta="' + focus.delta + '"]:not([disabled])', bagDialog) || $('[data-dialog-close]', bagDialog);
				if (target) { target.focus({ preventScroll: true }); }
			}
			return true;
		};
		var bagAlert = function () {
			var text = bagDialog.getAttribute('data-error');
			var host = $('.theme-bag-content', bagDialog);
			if (!text || !host) { return; }
			var note = $('.theme-bag-content > .theme-cart-line-alert', bagDialog) || document.createElement('p');
			note.className = 'theme-cart-line-alert';
			note.setAttribute('role', 'alert');
			note.textContent = text;
			host.insertBefore(note, host.firstChild);
		};
		var refreshBag = function (focus) {
			return fetch(bagDialog.getAttribute('data-drawer-url'), { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) { if (!fillBag(html, focus)) { bagAlert(); } }).catch(function () { bagAlert(); });
		};
		var postQuantity = function (id, qty, focus) {
			if (bagBusy) { return; }
			bagBusy = true;
			bagDialog.classList.add('is-busy');
			var body = new FormData();
			body.append('item[' + id + ']', String(qty));
			fetch(bagDialog.getAttribute('data-quantities-url'), { method: 'POST', body: body, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
				.then(function (r) {
					if (r.ok) { return ''; }
					return r.json().then(function (msg) { return typeof msg === 'string' ? msg : ''; }, function () { return ''; });
				})
				.then(function (msg) { return refreshBag(focus).then(function () { if (msg) { bagLineAlert(id, msg); } }); })
				.then(function () { bagBusy = false; bagDialog.classList.remove('is-busy'); })
				.catch(function () { bagBusy = false; bagDialog.classList.remove('is-busy'); });
		};
		var bagLineAlert = function (id, msg) {
			var line = $$('.theme-cart-line', bagDialog).filter(function (row) { return row.getAttribute('data-cart-line-id') === String(id); })[0];
			var host = line ? $('.theme-cart-line-info', line) : null;
			if (!host) { return; }
			var plain = document.createElement('textarea');
			plain.innerHTML = msg;
			var note = $('.theme-cart-line-alert', host) || document.createElement('p');
			note.className = 'theme-cart-line-alert';
			note.setAttribute('role', 'alert');
			note.textContent = plain.value;
			host.appendChild(note);
		};
		bagDialog.addEventListener('click', function (e) {
			var qtyBtn = e.target.closest('[data-qty]');
			if (qtyBtn && !qtyBtn.disabled) {
				var line = qtyBtn.closest('.theme-cart-line');
				var out = line ? $('output', line) : null;
				var current = out ? parseInt(out.textContent, 10) || 1 : 1;
				var delta = parseInt(qtyBtn.getAttribute('data-delta'), 10) || 0;
				var limitBtn = line ? $('[data-delta="1"]', line) : null;
				var limit = parseInt(limitBtn ? limitBtn.getAttribute('data-max') : '', 10) || 20;
				postQuantity(qtyBtn.getAttribute('data-qty'), Math.max(1, Math.min(limit, current + delta)), { id: qtyBtn.getAttribute('data-qty'), delta: qtyBtn.getAttribute('data-delta') });
				return;
			}
			var removeBtn = e.target.closest('[data-remove]');
			if (removeBtn) { postQuantity(removeBtn.getAttribute('data-remove'), 0, null); }
		});
		var bagOpeners = $$('[data-action="bag"]');
		bagOpeners.forEach(function (btn) { btn.addEventListener('click', function () { refreshBag(null); }); });
	}

	$$('.theme-home-logo-rail').forEach(function (rail) {
		rail.addEventListener('focusout', function (e) {
			if (!e.relatedTarget || !rail.contains(e.relatedTarget)) { rail.scrollLeft = 0; }
		});
		rail.addEventListener('focusin', function (e) {
			var item = e.target.closest('.theme-logo-rail-item');
			if (!item) { return; }
			window.requestAnimationFrame(function () {
				var box = rail.getBoundingClientRect();
				var spot = item.getBoundingClientRect();
				if (spot.left < box.left || spot.right > box.right) { rail.scrollLeft += (spot.left + spot.width / 2) - (box.left + box.width / 2); }
			});
		});
	});
	if (!reduceMotion) {
		var ambientLight = window.matchMedia('(max-width: 760px)').matches || !!(navigator.connection && navigator.connection.saveData);
		$$('video[data-ambient-video]').forEach(function (film) {
			if (ambientLight && film.getAttribute('poster')) { return; }
			var startFilm = function () { var attempt = film.play(); if (attempt && attempt.catch) { attempt.catch(function () {}); } };
			document.addEventListener('visibilitychange', function () { if (document.hidden) { film.pause(); } else { startFilm(); } });
			startFilm();
		});
	}


	var catalogGrid = document.getElementById('catalog-grid');
	if (catalogGrid) {
		var catalogTiles = $$('.theme-collection-card', catalogGrid);
		var catalogSearch = document.getElementById('catalog-search');
		var catalogSort = document.getElementById('catalog-sort');
		var catalogCount = document.getElementById('catalog-count');
		var catalogEmpty = document.getElementById('catalog-empty');
		var catalogFilter = 'all';
		var applyCatalog = function () {
			var q = catalogSearch ? catalogSearch.value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() : '';
			var shown = 0;
			catalogTiles.forEach(function (tile) {
				var words = ' ' + (tile.getAttribute('data-game-search') || tile.getAttribute('data-game-name'));
				var match = !q || words.indexOf(' ' + q) !== -1 || (q.length > 3 && tile.getAttribute('data-game-name').indexOf(q) !== -1);
				var hit = match && (catalogFilter !== 'new' || tile.getAttribute('data-game-new') === '1');
				tile.hidden = !hit;
				if (hit) { shown++; }
			});
			var mode = catalogSort ? catalogSort.value : 'featured';
			var sorted = catalogTiles.slice().sort(function (a, b) {
				if (mode === 'name') { return a.getAttribute('data-game-name').localeCompare(b.getAttribute('data-game-name')); }
				if (mode === 'price') {
					var pa = parseFloat(a.getAttribute('data-game-price')) || Infinity;
					var pb = parseFloat(b.getAttribute('data-game-price')) || Infinity;
					if (pa === 0) { pa = Infinity; }
					if (pb === 0) { pb = Infinity; }
					return pa - pb;
				}
				return (parseInt(a.getAttribute('data-game-order'), 10) || 0) - (parseInt(b.getAttribute('data-game-order'), 10) || 0);
			});
			sorted.forEach(function (tile, i) { tile.style.order = String(i); tile.style.setProperty('--theme-card-order', String(i % 12)); });
			if (catalogCount) {
				var tpl = catalogCount.getAttribute('data-count-template') || '%s';
				catalogCount.textContent = shown === 1 && catalogCount.getAttribute('data-count-one') ? catalogCount.getAttribute('data-count-one') : tpl.replace('%s', shown);
			}
			if (catalogEmpty) { catalogEmpty.hidden = shown > 0; }
			catalogGrid.hidden = shown === 0;
		};
		if (catalogSearch) { catalogSearch.addEventListener('input', applyCatalog); }
		if (catalogSort) { catalogSort.addEventListener('change', applyCatalog); }
		$$('.theme-filter-chips [data-filter]').forEach(function (chip) {
			chip.addEventListener('click', function () {
				catalogFilter = chip.getAttribute('data-filter');
				$$('.theme-filter-chips [data-filter]').forEach(function (other) { other.classList.toggle('active', other === chip); other.setAttribute('aria-pressed', String(other === chip)); });
				applyCatalog();
			});
		});
		document.addEventListener('click', function (e) {
			if (e.target.closest && e.target.closest('[data-catalog-reset]')) {
				if (catalogSearch) { catalogSearch.value = ''; }
				catalogFilter = 'all';
				$$('.theme-filter-chips [data-filter]').forEach(function (other) { var on = other.getAttribute('data-filter') === 'all'; other.classList.toggle('active', on); other.setAttribute('aria-pressed', String(on)); });
				applyCatalog();
			}
		});
	}

	var categorySwitch = document.getElementById('category-game');
	if (categorySwitch) {
		categorySwitch.addEventListener('change', function () {
			if (categorySwitch.value) { window.location.href = categorySwitch.value; }
		});
	}

	var galleryStage = document.getElementById('product-gallery-stage');
	if (galleryStage) {
		var stageImg = $('img', galleryStage);
		var stageCaption = $('.theme-gallery-caption', galleryStage);
		var stageCurrent = document.getElementById('gallery-current');
		var stageVideo = null;
		var stagePlay = $('[data-gallery-play]', galleryStage);
		if (stagePlay) {
			stagePlay.addEventListener('click', function () {
				var first = $('.theme-product-gallery-thumbnails [data-gallery-index="0"]');
				if (first) { first.click(); }
			});
		}
		var clearStageVideo = function () {
			if (stageVideo) { if (stageVideo.pause) { stageVideo.pause(); } stageVideo.remove(); stageVideo = null; }
			galleryStage.classList.remove('is-embed', 'is-video');
			if (stageImg) { stageImg.hidden = false; }
			if (stagePlay) { stagePlay.hidden = true; }
		};
		$$('.theme-product-gallery-thumbnails [data-gallery-index]').forEach(function (thumb) {
			thumb.addEventListener('click', function () {
				$$('.theme-product-gallery-thumbnails [data-gallery-index]').forEach(function (other) { other.setAttribute('aria-pressed', String(other === thumb)); });
				if (stageCaption) { stageCaption.textContent = (thumb.getAttribute('data-gallery-video') || thumb.getAttribute('data-gallery-embed')) ? thumb.getAttribute('data-gallery-label') : ''; }
				if (stageCurrent) { stageCurrent.textContent = String((parseInt(thumb.getAttribute('data-gallery-index'), 10) || 0) + 1); }
				var video = thumb.getAttribute('data-gallery-video') || '';
				var embed = thumb.getAttribute('data-gallery-embed') || '';
				clearStageVideo();
				if (embed !== '') {
					if (stageImg) { stageImg.hidden = true; }
					stageVideo = document.createElement('iframe');
					stageVideo.src = embed + (embed.indexOf('?') === -1 ? '?' : '&') + 'autoplay=1';
					stageVideo.title = thumb.getAttribute('data-gallery-label') || '';
					stageVideo.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
					stageVideo.allowFullscreen = true;
					stageVideo.referrerPolicy = 'strict-origin-when-cross-origin';
					galleryStage.classList.add('is-embed');
					galleryStage.insertBefore(stageVideo, galleryStage.firstChild);
					return;
				}
				if (video === '') {
					if (stageImg) {
						var stageSet = thumb.getAttribute('data-gallery-srcset') || '';
						if (stageSet) { stageImg.setAttribute('srcset', stageSet); } else { stageImg.removeAttribute('srcset'); }
						stageImg.src = thumb.getAttribute('data-gallery-src');
					}
					return;
				}
				if (stageImg) { stageImg.hidden = true; }
				stageVideo = document.createElement('video');
				stageVideo.controls = true;
				stageVideo.playsInline = true;
				stageVideo.preload = 'metadata';
				stageVideo.poster = thumb.getAttribute('data-gallery-src') || '';
				stageVideo.src = video;
				stageVideo.volume = 0.5;
				galleryStage.classList.add('is-video');
				galleryStage.insertBefore(stageVideo, galleryStage.firstChild);
				var attempt = stageVideo.play();
				if (attempt && attempt.catch) { attempt.catch(function () {}); }
			});
		});
	}

	var purchaseSticky = $('.theme-purchase-sticky');
	if (purchaseSticky) {
		var stickyFit = function () { purchaseSticky.style.setProperty('--theme-purchase-card-height', purchaseSticky.offsetHeight + 'px'); };
		if ('ResizeObserver' in window) { new ResizeObserver(stickyFit).observe(purchaseSticky); }
		window.addEventListener('resize', stickyFit);
		stickyFit();
		var stickyTop = null;
		var stickyLastY = window.scrollY;
		var stickyApply = function (shift) {
			var min = window.innerHeight - purchaseSticky.offsetHeight - 24;
			if (min >= 105 || getComputedStyle(purchaseSticky).position !== 'sticky') {
				stickyTop = null;
				purchaseSticky.style.removeProperty('top');
				return;
			}
			if (stickyTop === null) { stickyTop = min; }
			stickyTop = Math.min(105, Math.max(min, stickyTop + shift));
			purchaseSticky.style.top = stickyTop + 'px';
		};
		window.addEventListener('scroll', function () {
			var y = window.scrollY;
			stickyApply(stickyLastY - y);
			stickyLastY = y;
		}, { passive: true });
		window.addEventListener('resize', function () { stickyApply(0); });
		purchaseSticky.addEventListener('focusin', function (e) {
			var target = e.target.closest('label') || e.target;
			requestAnimationFrame(function () {
				requestAnimationFrame(function () {
					var box = target.getBoundingClientRect();
					if (box.top < 117) { stickyApply(117 - box.top); } else if (box.bottom > window.innerHeight - 12) { stickyApply(window.innerHeight - 12 - box.bottom); }
					box = target.getBoundingClientRect();
					if (box.top < 105) { window.scrollBy(0, box.top - 117); } else if (box.bottom > window.innerHeight) { window.scrollBy(0, box.bottom - window.innerHeight + 12); }
				});
			});
		});
		stickyApply(0);
	}

	var purchasePanel = $('[data-purchase-panel]');
	if (purchasePanel) {
		var panelPrice = document.getElementById('theme-purchase-price');
		var panelDuration = document.getElementById('purchase-duration');
		var panelQtyOut = document.getElementById('theme-purchase-quantity');
		var panelQtyField = $('[data-purchase-quantity-field]', purchasePanel);
		var panelTotalBox = $('.theme-purchase-selected-total', purchasePanel);
		var panelTotal = document.getElementById('purchase-total');
		var panelBusy = false;
		var money = function (amount) {
			var code = purchasePanel.getAttribute('data-currency') || 'USD';
			try {
				return new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency: code }).format(amount);
			} catch (e) {
				return amount.toFixed(2) + ' ' + code;
			}
		};
		var selectedVariant = function () { return $('input[name="variant"]:checked', purchasePanel); };
		var chosenAddons = function () {
			return $$('[data-addon-pick]:checked', purchasePanel).map(function (pick) {
				var card = pick.closest('[data-addon]');
				var plan = card ? $('[data-addon-plans] input:checked', card) : null;
				return parseFloat((plan || pick).getAttribute('data-price')) || 0;
			});
		};
		$$('[data-addon]', purchasePanel).forEach(function (card) {
			var pick = $('[data-addon-pick]', card);
			var plans = $('[data-addon-plans]', card);
			var priceOut = $('[data-addon-price]', card);
			if (!pick || !plans) { return; }
			plans.hidden = !pick.checked;
			pick.addEventListener('change', function () { plans.hidden = !pick.checked; });
			plans.addEventListener('change', function (e) {
				var plan = e.target.closest('input[type="radio"]');
				if (plan && priceOut) { priceOut.textContent = plan.getAttribute('data-price-text'); }
			});
		});
		var panelQty = function () { return Math.max(1, parseInt(panelQtyOut ? panelQtyOut.textContent : '1', 10) || 1); };
		var panelStock = $('[data-purchase-stock]', purchasePanel);
		var panelMax = function () {
			var variant = selectedVariant();
			return Math.max(1, parseInt(variant ? variant.getAttribute('data-max') : '', 10) || 99);
		};
		var fieldWrap = $('[data-purchase-fields]', purchasePanel);
		var fieldBlocks = $$('[data-field-variants]', purchasePanel);
		var syncFields = function (variant) {
			var key = variant ? ',' + variant.value + ',' : '';
			var shown = 0;
			fieldBlocks.forEach(function (block) {
				var on = key !== '' && block.getAttribute('data-field-variants').indexOf(key) !== -1;
				block.hidden = !on;
				block.disabled = !on;
				if (on) { shown++; }
			});
			if (fieldWrap) { fieldWrap.hidden = shown === 0; }
		};
		var syncPanel = function () {
			var variant = selectedVariant();
			syncFields(variant);
			if (!variant) { return; }
			if (panelPrice) { panelPrice.textContent = variant.getAttribute('data-price-text'); }
			if (panelDuration) { panelDuration.textContent = variant.getAttribute('data-label') ? '· ' + variant.getAttribute('data-label') : ''; }
			var max = panelMax();
			var qty = Math.min(max, panelQty());
			if (panelQtyOut && panelQtyOut.textContent !== String(qty)) { panelQtyOut.textContent = String(qty); }
			if (panelQtyField) { panelQtyField.value = String(qty); }
			if (panelStock) {
				var leftText = variant.getAttribute('data-left-text') || '';
				var showLeft = leftText !== '' && (variant.hasAttribute('data-low') || qty >= max);
				if (panelStock.textContent !== (showLeft ? leftText : '')) { panelStock.textContent = showLeft ? leftText : ''; }
				panelStock.hidden = !showLeft;
			}
			var addons = chosenAddons();
			var total = (parseFloat(variant.getAttribute('data-price')) || 0) * qty;
			addons.forEach(function (price) { total += price; });
			var showTotal = qty > 1 || addons.length > 0;
			if (panelTotalBox) { panelTotalBox.hidden = !showTotal; }
			if (panelTotal && showTotal) { panelTotal.textContent = (/^≈/.test(variant.getAttribute('data-price-text') || '') ? '≈ ' : '') + money(total); }
			var minus = $('[data-purchase-qty="-1"]', purchasePanel);
			var plus = $('[data-purchase-qty="1"]', purchasePanel);
			if (minus) { minus.disabled = qty <= 1; }
			if (plus) { plus.disabled = qty >= max; }
		};
		purchasePanel.addEventListener('change', syncPanel);
		$$('[data-purchase-qty]', purchasePanel).forEach(function (btn) {
			btn.addEventListener('click', function () {
				var qty = Math.max(1, Math.min(panelMax(), panelQty() + (parseInt(btn.getAttribute('data-purchase-qty'), 10) || 0)));
				if (panelQtyOut) { panelQtyOut.textContent = String(qty); }
				syncPanel();
			});
		});
		var addEverything = function () {
			if (!selectedVariant()) { return Promise.reject(new Error('no variant')); }
			syncPanel();
			if (purchasePanel.reportValidity && !purchasePanel.reportValidity()) { return Promise.reject(new Error('fields')); }
			var body = new FormData(purchasePanel);
			body.append('cart', '1');
			return fetch(purchasePanel.getAttribute('action'), { method: 'POST', body: body, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { return r.json(); }).then(function (result) { return [result]; });
		};
		var finishAdd = function (results) {
			var count = results.reduce(function (best, r) { var n = parseInt(r && r.count, 10); return isNaN(n) ? best : Math.max(best, n); }, -1);
			var drawer = results.reduce(function (last, r) { return (r && typeof r.bag === 'string') ? r.bag : last; }, '');
			if (drawer && typeof fillBag === 'function') { fillBag(drawer, null); }
			var showCount = function () {
				if (count < 0) { return; }
				$$('[data-cart-count]').forEach(function (badge) {
					badge.textContent = String(count);
					badge.hidden = count === 0;
					badge.classList.add('is-bumped');
					window.setTimeout(function () { badge.classList.remove('is-bumped'); }, 600);
				});
			};
			var addedMsg = $('[data-order-added-msg]', purchasePanel);
			if (addedMsg) {
				addedMsg.textContent = '';
				window.setTimeout(function () { addedMsg.textContent = addedMsg.getAttribute('data-added-text') || ''; }, 60);
			}
			var addBtn = $('[data-order-add]', purchasePanel);
			if (addBtn) {
				addBtn.classList.add('is-added');
				window.setTimeout(function () { addBtn.classList.remove('is-added'); }, 1200);
			}
			var bag = $('.theme-bag-toggle');
			var art = $('.theme-product-gallery img, .theme-product-layout img');
			if (!bag || !addBtn || !document.body.animate || reduceMotion) { showCount(); return; }
			var from = addBtn.getBoundingClientRect();
			var to = bag.getBoundingClientRect();
			var chip = document.createElement('span');
			chip.className = 'theme-fly-to-cart';
			if (art) { var copy = document.createElement('img'); copy.src = art.currentSrc || art.src; copy.alt = ''; chip.appendChild(copy); }
			chip.style.left = (from.left + from.width / 2 - 22) + 'px';
			chip.style.top = (from.top + from.height / 2 - 22) + 'px';
			document.body.appendChild(chip);
			var dx = (to.left + to.width / 2) - (from.left + from.width / 2);
			var dy = (to.top + to.height / 2) - (from.top + from.height / 2);
			var trip = chip.animate([
				{ transform: 'translate(0,0) scale(1)', opacity: 1 },
				{ transform: 'translate(' + (dx * 0.45) + 'px,' + (dy - 140) + 'px) scale(.85)', opacity: 1, offset: 0.55 },
				{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.2)', opacity: 0.5 }
			], { duration: 760, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
			trip.onfinish = function () {
				chip.remove();
				bag.classList.add('is-bumped');
				window.setTimeout(function () { bag.classList.remove('is-bumped'); }, 600);
				showCount();
			};
		};
		var addBtn = $('[data-order-add]', purchasePanel);
		if (addBtn) {
			addBtn.addEventListener('click', function () {
				if (panelBusy) { return; }
				panelBusy = true;
				addBtn.disabled = true;
				var hadFocus = document.activeElement === addBtn;
				addEverything().then(function (results) {
					panelBusy = false;
					addBtn.disabled = false;
					if (hadFocus && (document.activeElement === document.body || !document.activeElement)) { addBtn.focus(); }
					var failed = results.find(function (r) { return !r || !isOk(r.ok); });
					if (failed && failed.redirect) { window.location.href = failed.redirect; return; }
					if (failed) {
						var cartField = document.createElement('input');
						cartField.type = 'hidden';
						cartField.name = 'cart';
						cartField.value = '1';
						purchasePanel.appendChild(cartField);
						purchasePanel.submit();
						return;
					}
					finishAdd(results);
				}).catch(function () { panelBusy = false; addBtn.disabled = false; if (hadFocus && (document.activeElement === document.body || !document.activeElement)) { addBtn.focus(); } });
			});
		}
		syncPanel();
	}

	var topicFilter = function (inputId, rowSelector, emptyId, attr) {
		var input = document.getElementById(inputId);
		if (!input) { return null; }
		var apply = function () {
			var q = input.value.trim().toLowerCase();
			var shown = 0;
			$$(rowSelector).forEach(function (row) {
				var hay = (attr ? (row.getAttribute(attr) || '') : '') + ' ' + row.textContent;
				var hit = !q || hay.toLowerCase().indexOf(q) !== -1;
				row.hidden = !hit;
				if (hit) { shown++; }
			});
			var empty = emptyId ? document.getElementById(emptyId) : null;
			if (empty) { empty.hidden = shown > 0; }
		};
		input.addEventListener('input', apply);
		input.addEventListener('keydown', function (e) {
			var q = input.value.trim();
			var first = $$(rowSelector).filter(function (row) { return !row.hidden && row.href; })[0];
			if (e.key !== 'Enter' || !q || !first) { return; }
			e.preventDefault();
			var target = new URL(first.href, window.location.href);
			if (target.origin === window.location.origin) { target.searchParams.set('q', q); }
			window.location.href = target.toString();
		});
		var preset = new URLSearchParams(window.location.search).get('q');
		if (preset && !input.value) { input.value = preset; apply(); }
		return input;
	};
	var supportSearch = topicFilter('support-search', '[data-help-topic]', 'support-empty', 'data-help-topic');
	topicFilter('guide-search', '.theme-guide-link', 'guides-empty', 'data-guide-name');
	var dmaSearch = document.getElementById('dma-search');
	if (dmaSearch) {
		var applyDma = function () {
			var q = dmaSearch.value.trim().toLowerCase();
			var shown = 0;
			$$('[data-dma-section] :is([data-dma-name], [data-shop-search])').forEach(function (card) {
				var hit = !q || (card.getAttribute('data-dma-name') || card.getAttribute('data-shop-search') || '').indexOf(q) !== -1;
				card.hidden = !hit;
				if (hit) { shown++; }
			});
			var countLabel = function (el, n) {
				var labels = [];
				try { labels = JSON.parse(el.getAttribute('data-count-labels') || '[]'); } catch (err) { labels = []; }
				el.textContent = labels[n] || String(n);
			};
			$$('[data-dma-section]').forEach(function (section) {
				var visible = $$(':is([data-dma-name], [data-shop-search]):not([hidden])', section).length;
				section.hidden = visible === 0;
				var sectionCount = $('[data-dma-section-count]', section);
				if (sectionCount) { countLabel(sectionCount, visible); }
				$$('.theme-dma-dock a, [data-dma-rail] a').forEach(function (link) {
					if (link.getAttribute('href') === '#' + section.id) { link.hidden = section.hidden; }
				});
			});
			var count = document.getElementById('dma-results-count');
			if (count) { countLabel(count, shown); }
			var empty = $('.theme-dma-search-empty');
			if (empty) { empty.hidden = shown > 0; }
			var dmaDock = $('.theme-dma-dock');
			if (dmaDock) { dmaDock.dispatchEvent(new CustomEvent('theme:dock-sync')); }
		};
		dmaSearch.addEventListener('input', applyDma);
		document.addEventListener('keydown', function (e) {
			if (e.key === '/' && document.activeElement !== dmaSearch && !e.target.closest('input, textarea, select, [contenteditable]')) {
				e.preventDefault();
				dmaSearch.focus();
			}
		});
	}
	if (supportSearch) {
		document.addEventListener('keydown', function (e) {
			if (e.key === '/' && document.activeElement !== supportSearch && !e.target.closest('input, textarea, select, [contenteditable]')) {
				e.preventDefault();
				supportSearch.focus();
			}
		});
	}
	var faqFilter = $('input[data-x-filter="faq"]');
	if (faqFilter) {
		var faqCategory = 'all';
		var applyFaq = function () {
			var q = faqFilter.value.trim().toLowerCase();
			var shown = 0;
			$$('.theme-faq-page-list [data-faq-item]').forEach(function (item) {
				var hit = (!q || (item.getAttribute('data-faq-search') || '').toLowerCase().indexOf(q) !== -1) && (faqCategory === 'all' || item.getAttribute('data-category') === faqCategory);
				item.hidden = !hit;
				if (hit) { shown++; }
			});
			var empty = $('[data-x-empty="faq"]');
			if (empty) { empty.hidden = shown > 0; }
		};
		faqFilter.addEventListener('input', applyFaq);
		var faqPreset = new URLSearchParams(window.location.search).get('q');
		if (faqPreset && !faqFilter.value) { faqFilter.value = faqPreset; }
		$$('[data-x-faq-category]').forEach(function (btn) {
			btn.addEventListener('click', function () {
				faqCategory = btn.getAttribute('data-x-faq-category') || 'all';
				$$('[data-x-faq-category]').forEach(function (other) { other.setAttribute('aria-pressed', String(other === btn)); });
				applyFaq();
				var row = btn.parentElement;
				var rowBox = row.getBoundingClientRect();
				var btnBox = btn.getBoundingClientRect();
				if (row.scrollWidth > row.clientWidth + 1 && (btnBox.left < rowBox.left || btnBox.right > rowBox.right)) {
					row.scrollTo({ left: row.scrollLeft + (btnBox.left + btnBox.width / 2) - (rowBox.left + rowBox.width / 2), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
				}
			});
		});
		applyFaq();
	}

	$$('main nav').forEach(function (strip) {
		var current = $('[aria-current]', strip);
		if (!current || strip.scrollWidth <= strip.clientWidth + 1) { return; }
		var stripBox = strip.getBoundingClientRect();
		var currentBox = current.getBoundingClientRect();
		strip.scrollLeft += (currentBox.left + currentBox.width / 2) - (stripBox.left + stripBox.width / 2);
	});

	$$('main nav').forEach(function (strip) {
		var syncEdges = function () {
			var room = /auto|scroll/.test(getComputedStyle(strip).overflowX) ? strip.scrollWidth - strip.clientWidth : 0;
			var pos = Math.abs(strip.scrollLeft);
			strip.classList.toggle('has-more-start', room > 2 && pos > 2);
			strip.classList.toggle('has-more-end', room > 2 && pos < room - 2);
		};
		strip.addEventListener('scroll', syncEdges, { passive: true });
		window.addEventListener('resize', syncEdges, { passive: true });
		syncEdges();
	});

	// Keyboard focus in a sideways-scrolling row: Chrome leaves a half-visible item where it is, so centre it.
	function keepFocusInRow(row, edge) {
		row.addEventListener('focusin', function (e) {
			var item = e.target;
			if (!item.matches(':focus-visible')) { return; }
			window.requestAnimationFrame(function () {
				var box = row.getBoundingClientRect();
				var spot = item.getBoundingClientRect();
				if (spot.left < box.left + edge || spot.right > box.right - edge) { row.scrollLeft += (spot.left + spot.width / 2) - (box.left + box.width / 2); }
			});
		});
	}
	$$('.theme-faq-sidebar nav').forEach(function (row) { keepFocusInRow(row, 0); });
	$$('.theme-account-content .theme-toolbar > .theme-segment').forEach(function (row) { keepFocusInRow(row, 0); });

	var forumSearch = document.getElementById('forum-search');
	if (forumSearch) {
		forumSearch.addEventListener('input', function () {
			var q = forumSearch.value.trim().toLowerCase();
			var shown = 0;
			$$('[data-forum-search]').forEach(function (el) {
				var hit = !q || el.textContent.toLowerCase().indexOf(q) !== -1;
				el.hidden = !hit;
				if (hit) { shown++; }
			});
			$$('[data-forum-group]').forEach(function (group) {
				group.hidden = !$$('[data-forum-search]', group).some(function (el) { return !el.hidden; });
			});
			var emptyForums = $('.theme-forum-search-empty');
			if (emptyForums) { emptyForums.hidden = shown > 0; }
		});
		document.addEventListener('keydown', function (e) {
			if (e.key === '/' && document.activeElement !== forumSearch && !e.target.closest('input, textarea, select, [contenteditable]')) {
				e.preventDefault();
				forumSearch.focus();
			}
		});
	}
	var topicFilter = $('input[data-x-filter="topics"]');
	if (topicFilter) {
		topicFilter.addEventListener('input', function () {
			var q = topicFilter.value.trim().toLowerCase();
			var shown = 0;
			$$('[data-x-topic]').forEach(function (row) {
				var hit = !q || (row.getAttribute('data-x-search') || '').indexOf(q) !== -1;
				row.hidden = !hit;
				if (hit) { shown++; }
			});
			var emptyTopics = $('[data-x-empty="topics"]');
			if (emptyTopics) { emptyTopics.hidden = shown > 0 || !$('[data-x-topic]'); }
		});
	}
	document.addEventListener('change', function (e) {
		if (e.target.matches && e.target.matches('select[data-x-navigate]') && e.target.value) {
			window.location.href = e.target.value;
		}
	});
	document.addEventListener('click', function (e) {
		var share = e.target.closest ? e.target.closest('[data-x-share]') : null;
		if (share && navigator.clipboard) {
			navigator.clipboard.writeText(window.location.href.split('#')[0]).then(function () {
				share.classList.add('is-copied');
				window.setTimeout(function () { share.classList.remove('is-copied'); }, 1200);
			}).catch(function () {});
		}
	});

	$$('[data-p-filter]').forEach(function (btn) {
		btn.addEventListener('click', function () {
			var value = btn.getAttribute('data-p-filter');
			$$('[data-p-filter]').forEach(function (other) {
				var on = other === btn;
				other.classList.toggle('selected', on);
				other.setAttribute('aria-pressed', String(on));
			});
			$$('[data-order-state]').forEach(function (row) {
				row.hidden = value !== 'all' && row.getAttribute('data-order-state') !== value;
			});
		});
	});
	document.addEventListener('click', function (e) {
		var reveal = e.target.closest ? e.target.closest('[data-p-reveal]') : null;
		if (reveal) {
			var code = $('code[data-key-code]', reveal.closest('article, .p-surface, li, div') || document);
			if (code) {
				var shown = code.getAttribute('data-shown') === '1';
				if (shown) {
					code.textContent = code.getAttribute('data-mask') || '•••• — •••• — •••• — ••••';
					code.setAttribute('data-shown', '0');
				} else {
					code.textContent = reveal.value || reveal.getAttribute('data-p-reveal');
					code.setAttribute('data-shown', '1');
				}
				var labelShow = reveal.getAttribute('data-label-show');
				var labelHide = reveal.getAttribute('data-label-hide');
				if (labelShow && labelHide) { reveal.setAttribute('aria-label', shown ? labelShow : labelHide); }
				reveal.setAttribute('aria-pressed', shown ? 'false' : 'true');
			}
			return;
		}
		var copy = e.target.closest ? e.target.closest('[data-p-copy]') : null;
		if (copy && navigator.clipboard) {
			navigator.clipboard.writeText(copy.value || copy.getAttribute('data-p-copy') || '').then(function () {
				copy.classList.add('is-copied');
				window.setTimeout(function () { copy.classList.remove('is-copied'); }, 1200);
			}).catch(function () {});
			return;
		}
		var readAll = e.target.closest ? e.target.closest('[data-p-read-all]') : null;
		if (readAll) {
			$$('.theme-unread-dot').forEach(function (dot) { dot.remove(); });
			readAll.disabled = true;
		}
	});

	$$('.theme-select select, .theme-select-wrap select, .theme-category-switch select, .theme-board-toolbar select, .theme-field select:not([data-native])').forEach(function (select, index) {
		if (select.dataset.enhanced) { return; }
		select.dataset.enhanced = 'true';
		select.tabIndex = -1;
		select.setAttribute('aria-hidden', 'true');
		select.classList.add('native-select-source');
		var box = document.createElement('div');
		box.className = 'custom-select';
		select.parentNode.insertBefore(box, select);
		box.appendChild(select);
		var label = select.getAttribute('aria-label') || ($('.visually-hidden', select.closest('label')) || {}).textContent || '';
		var btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'select-trigger';
		btn.setAttribute('aria-haspopup', 'listbox');
		btn.setAttribute('aria-expanded', 'false');
		btn.setAttribute('aria-controls', 'select-menu-' + index);
		btn.setAttribute('aria-label', label);
		btn.innerHTML = '<span class="select-value"></span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m7 10 5 5 5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
		box.appendChild(btn);
		var menu = document.createElement('div');
		menu.className = 'select-menu';
		menu.id = 'select-menu-' + index;
		menu.hidden = true;
		var search = null;
		if (select.options.length > 10) {
			search = document.createElement('input');
			search.type = 'search';
			search.placeholder = label;
			search.setAttribute('aria-label', label);
			menu.appendChild(search);
		}
		var list = document.createElement('div');
		list.className = 'select-options';
		list.setAttribute('role', 'listbox');
		list.setAttribute('aria-label', label);
		menu.appendChild(list);
		Array.prototype.forEach.call(select.options, function (option) {
			var row = document.createElement('button');
			row.type = 'button';
			row.setAttribute('role', 'option');
			row.dataset.value = option.value || option.textContent;
			row.textContent = option.textContent;
			list.appendChild(row);
		});
		box.appendChild(menu);
		var sync = function () {
			$('.select-value', btn).textContent = select.selectedOptions[0] ? select.selectedOptions[0].textContent : '';
			$$('[role="option"]', list).forEach(function (row) { row.setAttribute('aria-selected', String(row.dataset.value === (select.value || select.selectedOptions[0].textContent))); });
		};
		var close = function () { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
		btn.addEventListener('click', function () {
			var open = menu.hidden;
			$$('.custom-select .select-menu').forEach(function (other) { other.hidden = true; });
			$$('.custom-select .select-trigger').forEach(function (other) { other.setAttribute('aria-expanded', 'false'); });
			menu.hidden = !open;
			btn.setAttribute('aria-expanded', String(open));
			if (open) {
				var rect = btn.getBoundingClientRect();
				if (getComputedStyle(menu).position === 'fixed') {
					menu.style.top = (rect.bottom + 6) + 'px';
					menu.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 280) - 12)) + 'px';
					menu.style.width = Math.max(rect.width, 280) + 'px';
				}
			}
			if (open && search) { search.value = ''; $$('[role="option"]', list).forEach(function (row) { row.hidden = false; }); search.focus(); }
		});
		window.addEventListener('scroll', close, { passive: true });
		window.addEventListener('resize', close, { passive: true });
		list.addEventListener('click', function (e) {
			var row = e.target.closest('[role="option"]');
			if (!row) { return; }
			var match = Array.prototype.find.call(select.options, function (o) { return (o.value || o.textContent) === row.dataset.value; });
			if (match) { select.value = match.value || match.textContent; }
			select.dispatchEvent(new Event('change', { bubbles: true }));
			sync();
			close();
			btn.focus();
		});
		if (search) {
			search.addEventListener('input', function () {
				var q = search.value.trim().toLowerCase();
				$$('[role="option"]', list).forEach(function (row) { row.hidden = q !== '' && row.textContent.toLowerCase().indexOf(q) === -1; });
			});
		}
		document.addEventListener('click', function (e) { if (!box.contains(e.target)) { close(); } });
		select.addEventListener('change', sync);
		sync();
	});

	var statusBoard = document.getElementById('status-board');
	if (statusBoard) {
		var statusLegend = [];
		var statusDates = [];
		try { statusLegend = JSON.parse(statusBoard.getAttribute('data-status-legend') || '[]'); } catch (err) { statusLegend = []; }
		try { statusDates = JSON.parse(statusBoard.getAttribute('data-status-dates') || '[]'); } catch (err) { statusDates = []; }
		var statusGroups = $$('[data-status-group]', statusBoard);
		var statusSearch = document.getElementById('status-search');
		var statusCount = document.getElementById('status-count');
		var statusEmpty = document.getElementById('status-empty');
		var statusExpand = $('[data-status-expand-all]', statusBoard);
		var statusFilterButtons = $$('[data-status-filter]');
		var statusFilter = '';
		var statusStoreKey = 'theme-status-open';
		var statusTotal = $$('.theme-status-product', statusBoard).length;
		var statusMotion = function () { return !window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
		var statusOpen = {};
		var statusSaved = null;
		try { statusSaved = JSON.parse(window.localStorage.getItem(statusStoreKey) || 'null'); } catch (err) { statusSaved = null; }
		statusGroups.forEach(function (group) {
			var key = group.getAttribute('data-status-group');
			statusOpen[key] = Array.isArray(statusSaved) ? statusSaved.indexOf(key) !== -1 : group.classList.contains('is-open');
		});
		var statusPanel = function (group) {
			var button = $('.theme-status-group-toggle', group);
			return button ? document.getElementById(button.getAttribute('aria-controls')) : null;
		};
		var fillPills = function (track) {
			if (track.hasAttribute('data-status-filled')) { return; }
			var html = '';
			(track.getAttribute('data-status-runs') || '').split(',').forEach(function (run) {
				var parts = run.split(':');
				var at = parseInt(parts[0], 10) || 0;
				var entry = statusLegend[at] || ['', 'none'];
				var tone = 'tone-st-' + String(entry[1]).replace(/[^a-z0-9_]/g, '');
				for (var d = 0, days = parseInt(parts[1], 10) || 0; d < days; d++) { html += '<i class="' + tone + '" data-status-at="' + at + '"></i>'; }
			});
			track.innerHTML = html;
			track.setAttribute('data-status-filled', '');
		};
		var setGroup = function (group, open, animate) {
			var button = $('.theme-status-group-toggle', group);
			var panel = statusPanel(group);
			if (!button || !panel) { return; }
			var token = (group.statusToken || 0) + 1;
			group.statusToken = token;
			button.setAttribute('aria-expanded', open ? 'true' : 'false');
			if (open) {
				$$('.theme-status-pills', group).forEach(fillPills);
				if (panel.hasAttribute('hidden')) {
					panel.removeAttribute('hidden');
					if (animate && statusMotion()) {
						group.classList.remove('is-open');
						void panel.offsetHeight;
					}
				}
				group.classList.add('is-open');
				return;
			}
			if (panel.contains(document.activeElement)) { button.focus(); }
			group.classList.remove('is-open');
			var finished = false;
			var finish = function (e) {
				if (finished || (e && e.target !== panel) || group.statusToken !== token) { return; }
				finished = true;
				panel.removeEventListener('transitionend', finish);
				panel.setAttribute('hidden', 'until-found');
			};
			if (animate && statusMotion()) {
				panel.addEventListener('transitionend', finish);
				setTimeout(finish, 450);
			} else {
				finish();
			}
		};
		var statusFiltering = function () { return statusFilter !== '' || (!!statusSearch && statusSearch.value.trim() !== ''); };
		var saveOpen = function () {
			var keys = Object.keys(statusOpen).filter(function (key) { return statusOpen[key]; });
			try { window.localStorage.setItem(statusStoreKey, JSON.stringify(keys)); } catch (err) {}
		};
		var syncExpand = function () {
			if (!statusExpand) { return; }
			var visible = statusGroups.filter(function (group) { return !group.hidden; });
			var allOpen = visible.length > 0 && visible.every(function (group) { return group.classList.contains('is-open'); });
			statusExpand.textContent = statusBoard.getAttribute(allOpen ? 'data-status-collapse' : 'data-status-expand') || '';
			statusExpand.setAttribute('data-status-mode', allOpen ? 'collapse' : 'expand');
		};
		var applyStatus = function () {
			var q = statusSearch ? statusSearch.value.trim().toLowerCase() : '';
			var active = statusFiltering();
			var shown = 0;
			statusGroups.forEach(function (group) {
				var groupHit = q !== '' && (group.getAttribute('data-status-search') || '').indexOf(q) !== -1;
				var hits = 0;
				$$('.theme-status-product', group).forEach(function (row) {
					var hit = (!q || groupHit || (row.getAttribute('data-status-search') || '').indexOf(q) !== -1) && (!statusFilter || row.getAttribute('data-status-key') === statusFilter);
					row.hidden = !hit;
					if (hit) { hits++; }
				});
				group.hidden = hits === 0;
				shown += hits;
				setGroup(group, active ? hits > 0 : !!statusOpen[group.getAttribute('data-status-group')], false);
			});
			if (statusCount) {
				statusCount.textContent = active ? (statusBoard.getAttribute('data-status-results') || '%1$s / %2$s').replace('%1$s', shown).replace('%2$s', statusTotal) : '';
			}
			if (statusEmpty) { statusEmpty.hidden = !(active && shown === 0); }
			$$('.theme-status-count [data-status-clear]', statusBoard).forEach(function (btn) { btn.hidden = !active; });
			syncExpand();
		};
		statusGroups.forEach(function (group) {
			var button = $('.theme-status-group-toggle', group);
			var panel = statusPanel(group);
			if (button) {
				button.addEventListener('click', function () {
					var open = button.getAttribute('aria-expanded') !== 'true';
					setGroup(group, open, true);
					if (!statusFiltering()) {
						statusOpen[group.getAttribute('data-status-group')] = open;
						saveOpen();
					}
					syncExpand();
				});
			}
			if (panel) {
				panel.addEventListener('beforematch', function () {
					setGroup(group, true, false);
					syncExpand();
				});
			}
		});
		if (statusExpand) {
			statusExpand.addEventListener('click', function () {
				var open = statusExpand.getAttribute('data-status-mode') !== 'collapse';
				statusGroups.forEach(function (group) {
					if (group.hidden) { return; }
					setGroup(group, open, false);
					if (!statusFiltering()) { statusOpen[group.getAttribute('data-status-group')] = open; }
				});
				if (!statusFiltering()) { saveOpen(); }
				syncExpand();
			});
		}
		if (statusSearch) { statusSearch.addEventListener('input', applyStatus); }
		statusFilterButtons.forEach(function (btn) {
			btn.addEventListener('click', function () {
				var value = btn.getAttribute('data-status-filter') || '';
				statusFilter = statusFilter === value ? '' : value;
				statusFilterButtons.forEach(function (other) { other.setAttribute('aria-pressed', other.getAttribute('data-status-filter') === statusFilter ? 'true' : 'false'); });
				applyStatus();
				if (statusFilter && statusBoard.getBoundingClientRect().top > window.innerHeight * 0.75) {
					statusBoard.scrollIntoView({ block: 'start', behavior: statusMotion() ? 'smooth' : 'auto' });
				}
			});
		});
		$$('[data-status-clear]', statusBoard).forEach(function (btn) {
			btn.addEventListener('click', function () {
				statusFilter = '';
				if (statusSearch) { statusSearch.value = ''; }
				statusFilterButtons.forEach(function (other) { other.setAttribute('aria-pressed', 'false'); });
				applyStatus();
				if (statusSearch) { statusSearch.focus(); }
			});
		});
		document.addEventListener('keydown', function (e) {
			if (e.key === '/' && statusSearch && document.activeElement !== statusSearch && !e.target.closest('input, textarea, select, [contenteditable]')) {
				e.preventDefault();
				statusSearch.focus();
			}
		});

		var statusTip = null;
		var statusTipTrack = null;
		var hideStatusTip = function () {
			if (statusTip) { statusTip.hidden = true; }
			if (statusTipTrack) {
				$$('.is-active', statusTipTrack).forEach(function (pill) { pill.classList.remove('is-active'); });
				statusTipTrack.removeAttribute('aria-describedby');
				statusTipTrack = null;
			}
		};
		var firstShownPill = function (track) {
			var first = 0;
			while (first < track.children.length - 1 && !track.children[first].offsetWidth) { first++; }
			return first;
		};
		var placeStatusTip = function () {
			var pill = statusTipTrack ? $('.is-active', statusTipTrack) : null;
			if (!statusTip || !pill) { return; }
			var box = pill.getBoundingClientRect();
			statusTip.style.visibility = (box.bottom < 0 || box.top > window.innerHeight) ? 'hidden' : '';
			var width = statusTip.getBoundingClientRect().width;
			statusTip.style.left = Math.max(10, Math.min(window.innerWidth - width - 10, box.left + box.width / 2 - width / 2)) + 'px';
			statusTip.style.top = Math.max(10, box.top - 44) + 'px';
		};
		var showStatusTip = function (track, index) {
			var pills = track.children;
			if (!pills.length) { return; }
			index = Math.max(firstShownPill(track), Math.min(pills.length - 1, index));
			var pill = pills[index];
			if (!statusTip) {
				statusTip = document.createElement('div');
				statusTip.id = 'status-history-tooltip';
				statusTip.className = 'status-history-tooltip';
				statusTip.setAttribute('role', 'tooltip');
				document.body.appendChild(statusTip);
			}
			if (statusTipTrack) { $$('.is-active', statusTipTrack).forEach(function (other) { other.classList.remove('is-active'); }); }
			statusTipTrack = track;
			track.statusIndex = index;
			pill.classList.add('is-active');
			var entry = statusLegend[parseInt(pill.getAttribute('data-status-at'), 10)] || ['', ''];
			statusTip.textContent = (statusDates[index] || '') + ' · ' + entry[0];
			statusTip.hidden = false;
			track.setAttribute('aria-describedby', statusTip.id);
			placeStatusTip();
		};
		var pillOf = function (target) {
			var pill = target && target.closest ? target.closest('.theme-status-pills > i') : null;
			return pill ? { pill: pill, track: pill.parentNode, index: Array.prototype.indexOf.call(pill.parentNode.children, pill) } : null;
		};
		statusBoard.addEventListener('pointerover', function (e) {
			var hit = pillOf(e.target);
			if (hit) { showStatusTip(hit.track, hit.index); }
		});
		statusBoard.addEventListener('pointerdown', function (e) {
			var hit = pillOf(e.target);
			if (hit) { showStatusTip(hit.track, hit.index); }
		});
		statusBoard.addEventListener('pointerout', function (e) {
			var track = e.target.closest ? e.target.closest('.theme-status-pills') : null;
			if (track && e.pointerType === 'mouse' && !track.contains(e.relatedTarget) && document.activeElement !== track) { hideStatusTip(); }
		});
		document.addEventListener('pointerdown', function (e) {
			if (statusTipTrack && !(e.target.closest && e.target.closest('.theme-status-pills'))) { hideStatusTip(); }
		});
		statusBoard.addEventListener('focusin', function (e) {
			if (e.target.matches && e.target.matches('.theme-status-pills') && statusTipTrack !== e.target) { showStatusTip(e.target, e.target.children.length - 1); }
		});
		statusBoard.addEventListener('focusout', function (e) {
			if (e.target.matches && e.target.matches('.theme-status-pills')) { hideStatusTip(); }
		});
		statusBoard.addEventListener('keydown', function (e) {
			var track = e.target.matches && e.target.matches('.theme-status-pills') ? e.target : null;
			if (!track || !track.children.length) { return; }
			var at = typeof track.statusIndex === 'number' ? track.statusIndex : track.children.length - 1;
			var moves = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: track.children.length - 1 };
			if (e.key === 'Escape') { if (statusTip && !statusTip.hidden) { hideStatusTip(); e.preventDefault(); } return; }
			if (!Object.prototype.hasOwnProperty.call(moves, e.key)) { return; }
			e.preventDefault();
			showStatusTip(track, document.documentElement.dir === 'rtl' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? at + (e.key === 'ArrowLeft' ? 1 : -1) : moves[e.key]);
		});
		window.addEventListener('scroll', function () { if (statusTipTrack) { placeStatusTip(); } }, { passive: true });
		statusBoard.addEventListener('keydown', function (e) {
			if (e.key !== 'Escape' || e.defaultPrevented) { return; }
			var group = e.target.closest ? e.target.closest('[data-status-group]') : null;
			var button = group ? $('.theme-status-group-toggle', group) : null;
			if (!button || !group.classList.contains('is-open')) { return; }
			e.preventDefault();
			button.click();
			button.focus();
		});

		var statusFeed = document.getElementById('status-feed');
		if (statusFeed && window.Intl) {
			try {
				var feedClock = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { hour: 'numeric', minute: '2-digit' });
				$$('[data-status-feed-item] time[datetime]', statusFeed).forEach(function (time) {
					var at = new Date(time.getAttribute('datetime'));
					if (!isNaN(at.getTime())) { time.textContent = feedClock.format(at); }
				});
			} catch (e) {}
		}
		var statusMore = statusFeed ? $('[data-status-feed-more]', statusFeed) : null;
		if (statusFeed && statusMore) {
			var feedStep = Math.max(1, parseInt(statusFeed.getAttribute('data-status-feed-size'), 10) || 6);
			var syncFeed = function () {
				$$('[data-status-feed-day]', statusFeed).forEach(function (day) { day.hidden = !$$('[data-status-feed-item]', day).some(function (item) { return !item.hidden; }); });
				statusMore.hidden = !$$('[data-status-feed-item]', statusFeed).some(function (item) { return item.hidden; });
			};
			statusMore.addEventListener('click', function () {
				var next = $$('[data-status-feed-item]', statusFeed).filter(function (item) { return item.hidden; }).slice(0, feedStep);
				next.forEach(function (item) { item.hidden = false; });
				syncFeed();
				var link = next.length ? $('a', next[0]) : null;
				if (link) { link.focus({ preventScroll: true }); }
			});
			syncFeed();
		}

		statusBoard.classList.add('is-ready');
		applyStatus();
		var openStatusHash = function () {
			var statusTarget = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
			var statusTargetGroup = statusTarget ? statusTarget.closest('[data-status-group]') : null;
			if (statusTargetGroup) {
				setGroup(statusTargetGroup, true, false);
				syncExpand();
				statusTargetGroup.scrollIntoView({ block: 'start' });
			}
		};
		openStatusHash();
		window.addEventListener('hashchange', openStatusHash);
	}

	var videoDialog = document.getElementById('theme-video-dialog');
	if (videoDialog) {
		document.addEventListener('click', function (e) {
			var trigger = e.target.closest ? e.target.closest('[data-video-src]') : null;
			if (!trigger || !videoDialog.showModal) { return; }
			e.preventDefault();
			var title = trigger.getAttribute('data-video-title') || '';
			var poster = trigger.getAttribute('data-video-poster') || '';
			videoDialog.innerHTML = '<div class="theme-dialog-head"><h2 id="video-title"></h2><button class="theme-icon-button" data-dialog-close aria-label="' + (videoDialog.getAttribute('data-close-label') || '') + '"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button></div><video controls autoplay playsinline preload="metadata"' + (poster ? ' poster=""' : '') + '></video>';
			$('#video-title', videoDialog).textContent = title;
			var movie = $('video', videoDialog);
			if (poster) { movie.setAttribute('poster', poster); }
			movie.setAttribute('aria-label', title);
			movie.src = trigger.getAttribute('data-video-src');
			closePanel();
			closeDialogs();
			videoDialog.showModal();
			document.body.classList.add('locked');
			movie.volume = 0.5;
			var attempt = movie.play();
			if (attempt && attempt.catch) { attempt.catch(function () {}); }
		});
	}

	var presence = $('.theme-presence-trigger[data-online]');
	if (presence) {
		var reading = $('[data-presence-count]', presence);
		var paintCount = function (count) {
			var text = String(Math.max(0, count));
			var digits = $$('.theme-counter-digit', reading);
			if (digits.length !== text.length) {
				reading.textContent = '';
				for (var i = 0; i < text.length; i++) {
					var digit = document.createElement('span');
					digit.className = 'theme-counter-digit';
					digit.style.setProperty('--theme-digit', text[i]);
					digit.style.setProperty('--theme-digit-delay', (i * 75) + 'ms');
					var reel = document.createElement('span');
					reel.className = 'theme-counter-reel';
					for (var n = 0; n <= 9; n++) { var s = document.createElement('span'); s.textContent = n; reel.appendChild(s); }
					digit.appendChild(reel);
					reading.appendChild(digit);
				}
			} else {
				digits.forEach(function (digit, i) { digit.style.setProperty('--theme-digit', text[i]); });
			}
			presence.setAttribute('aria-label', text + ' online');
		};
		var pollPresence = function () {
			if (document.hidden) { return; }
			fetch(presence.getAttribute('data-online'), { headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (data) {
				var count = parseInt(data && (data.count !== undefined ? data.count : data), 10);
				if (!isNaN(count) && count >= 0) { paintCount(count); }
			}).catch(function () {});
		};
		window.setInterval(pollPresence, 45000);
	}
	var historyChart = $('.theme-presence-history-chart');
	if (historyChart) {
		var values = (historyChart.getAttribute('data-presence-values') || '').split(',').map(Number).filter(function (v) { return !isNaN(v); });
		var pills = $$('[data-presence-day]');
		var plot = $('[data-presence-plot]', historyChart);
		var cursor = $('.theme-presence-chart-cursor', historyChart);
		var tooltip = $('.theme-presence-chart-tooltip');
		var detailDate = $('[data-presence-detail-date]');
		var statPeak = $('[data-presence-stat-peak]');
		var left = 8, right = 332, top = 20, bottom = 111;
		var max = Math.max.apply(null, values.concat([1]));
		var xAt = function (i) { return values.length > 1 ? left + (right - left) * i / (values.length - 1) : (left + right) / 2; };
		var yAt = function (v) { return bottom - (bottom - top) * (v / max); };
		if (plot && values.length) {
			var line = values.map(function (v, i) { return (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(v).toFixed(1); }).join(' ');
			var area = line + 'L' + right + ' ' + bottom + 'H' + left + 'Z';
			plot.innerHTML = '<path d="' + area + '" fill="url(#presence-history-fill)"/>' +
				'<path class="history-trace" d="' + line + '" stroke="#78e4b7" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" pathLength="100"/>' +
				values.map(function (v, i) {
					var label = (pills[i] ? pills[i].getAttribute('data-presence-date') : '') + ' · ' + v;
					return '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(v).toFixed(1) + '" r="' + (i === values.length - 1 ? 3.5 : 2) + '" fill="' + (i === values.length - 1 ? '#c1f9df' : '#62cda0') + '"><title>' + label + '</title></circle>';
				}).join('');
			var axisStart = $('[data-presence-axis-start]', historyChart);
			var axisEnd = $('[data-presence-axis-end]', historyChart);
			if (axisStart && pills[0]) { axisStart.textContent = pills[0].querySelector('span').textContent; }
			if (axisEnd && pills[pills.length - 1]) { axisEnd.textContent = pills[pills.length - 1].querySelector('span').textContent; }
		}
		var select = function (index) {
			if (!values.length) { return; }
			index = Math.max(0, Math.min(values.length - 1, index));
			pills.forEach(function (pill, i) { pill.setAttribute('aria-pressed', i === index ? 'true' : 'false'); });
			if (detailDate && pills[index]) { detailDate.textContent = pills[index].getAttribute('data-presence-date'); }
			if (statPeak) { statPeak.textContent = String(values[index]); }
			historyChart.setAttribute('data-chart-index', String(index));
			if (cursor) {
				cursor.setAttribute('visibility', 'visible');
				cursor.setAttribute('transform', 'translate(' + xAt(index).toFixed(1) + ' 0)');
				var dot = cursor.querySelector('circle');
				if (dot) { dot.setAttribute('cy', yAt(values[index]).toFixed(1)); }
			}
			if (tooltip && pills[index]) {
				tooltip.hidden = false;
				tooltip.textContent = pills[index].getAttribute('data-presence-date') + ' · ' + values[index];
			}
		};
		pills.forEach(function (pill, i) { pill.addEventListener('click', function () { select(i); }); });
		historyChart.addEventListener('pointermove', function (e) {
			if (values.length < 2) { return; }
			var rect = historyChart.getBoundingClientRect();
			var fx = (e.clientX - rect.left) / rect.width * 340;
			var index = Math.round((fx - left) / ((right - left) / (values.length - 1)));
			select(index);
			if (tooltip) {
				tooltip.style.left = Math.min(84, Math.max(4, (e.clientX - rect.left) / rect.width * 100 - 8)) + '%';
			}
		});
		historyChart.style.cursor = 'crosshair';
		historyChart.addEventListener('keydown', function (e) {
			var current = parseInt(historyChart.getAttribute('data-chart-index'), 10) || 0;
			if (e.key === 'ArrowRight') { e.preventDefault(); select(current + 1); }
			else if (e.key === 'ArrowLeft') { e.preventDefault(); select(current - 1); }
			else if (e.key === 'Home') { e.preventDefault(); select(0); }
			else if (e.key === 'End') { e.preventDefault(); select(values.length - 1); }
		});
	}

	var homeFilmsData = $('[data-home-films]');
	var homeScreen = document.getElementById('home-screen');
	if (homeFilmsData && homeScreen) {
		var films = [];
		try { films = JSON.parse(homeFilmsData.getAttribute('data-home-films')) || []; } catch (e) { films = []; }
		var homeSection = homeScreen.closest('.theme-home-films');
		var filmStage = $('.theme-home-film-stage', homeSection);
		var filmPicture = $('.theme-home-screen-picture', homeScreen);
		var filmPreview = $('video', filmPicture);
		var filmPoster = $('img', filmPicture);
		var filmOptions = $$('[data-home-film]', homeSection);
		var filmAnnouncement = $('.theme-home-film-announcement', homeSection);
		var activeFilm = 0;
		var filmMotion = [];
		var filmSwipe = null;
		var suppressWatchUntil = 0;
		var previewWanted = false;
		var stopFilmPreview = function () {
			previewWanted = false;
			if (filmPreview) { filmPreview.pause(); }
			filmPicture.classList.remove('is-playing');
		};
		var slowLink = function () {
			var link = navigator.connection;
			return !!link && (link.saveData || /(^|-)2g$/.test(link.effectiveType || ''));
		};
		var startFilmPreview = function () {
			var src = films[activeFilm] ? films[activeFilm].preview : '';
			if (!src || !filmPreview || reduceMotion || filmMotion.length || slowLink() || document.hidden) { return; }
			var dialog = document.getElementById('theme-video-dialog');
			if (dialog && dialog.open) { return; }
			previewWanted = true;
			if (filmPreview.getAttribute('src') !== src) { filmPreview.src = src; } else if (!filmPicture.classList.contains('is-playing')) { filmPreview.currentTime = 0; }
			var attempt = filmPreview.play();
			if (attempt && attempt.then) {
				attempt.then(function () {
					if (previewWanted) { filmPicture.classList.add('is-playing'); } else { filmPreview.pause(); }
				}).catch(function () {});
			}
		};
		var updateNeighbour = function (direction, index) {
			var button = $('.theme-home-film-' + direction, homeSection);
			var film = films[index];
			if (!button || !film) { return; }
			var image = $('img', button);
			if (image) { image.src = film.poster; }
			var title = $('strong', button);
			if (title) { title.textContent = film.title; }
			button.setAttribute('aria-label', (direction === 'previous' ? 'Previous film: ' : 'Next film: ') + film.title);
		};
		var cancelFilmMotion = function () {
			filmMotion.forEach(function (animation) { animation.cancel(); });
			filmMotion = [];
			$$('.theme-home-film-ghost', filmStage).forEach(function (ghost) { ghost.remove(); });
		};
		var filmSnapshot = function () {
			var ghost = homeScreen.cloneNode(true);
			ghost.classList.add('theme-home-film-ghost');
			ghost.inert = true;
			ghost.setAttribute('aria-hidden', 'true');
			[ghost].concat($$('[id],[aria-labelledby],[data-video-src]', ghost)).forEach(function (el) {
				el.removeAttribute('id');
				el.removeAttribute('aria-labelledby');
				el.removeAttribute('data-video-src');
			});
			var clip = $('video', ghost);
			if (clip) { clip.remove(); }
			filmStage.appendChild(ghost);
			return ghost;
		};
		var slideFilm = function (ghost, direction) {
			var travel = Math.min(homeScreen.clientWidth * .32, 240);
			var timing = { duration: 680, easing: 'cubic-bezier(.22,1,.36,1)' };
			var running = [
				ghost.animate([{ transform: 'translateX(-50%) scale(1)', opacity: 1 }, { transform: 'translateX(calc(-50% + ' + (-direction * travel) + 'px)) scale(.92)', opacity: 0 }], Object.assign({}, timing, { fill: 'forwards' })),
				homeScreen.animate([{ transform: 'translateX(' + (direction * travel) + 'px) scale(.94)', opacity: 0 }, { transform: 'translateX(0) scale(1)', opacity: 1 }], timing)
			].concat($$('.theme-home-film-neighbour>img,.theme-home-neighbour-caption', filmStage).map(function (el) {
				return el.animate([{ transform: 'translateX(' + (direction * 45) + 'px)', opacity: .15 }, { transform: 'translateX(0)', opacity: 1 }], Object.assign({}, timing, { duration: 760 }));
			}));
			filmMotion = running;
			Promise.allSettled(running.map(function (animation) { return animation.finished; })).then(function () {
				ghost.remove();
				running.forEach(function (animation) { animation.cancel(); });
				if (filmMotion === running) { filmMotion = []; }
			});
		};
		var selectFilm = function (index, direction) {
			if (!films.length) { return; }
			index = ((index % films.length) + films.length) % films.length;
			if (index === activeFilm) { return; }
			var distance = (index - activeFilm + films.length) % films.length;
			direction = direction || ((distance <= films.length / 2) ? 1 : -1);
			stopFilmPreview();
			cancelFilmMotion();
			var ghost = !reduceMotion ? filmSnapshot() : null;
			activeFilm = index;
			var film = films[index];
			filmOptions.forEach(function (button, i) { button.setAttribute('aria-pressed', String(i === index)); });
			if (filmPoster) { filmPoster.src = film.poster; filmPoster.alt = film.title + ' gameplay'; }
			if (filmPreview) { filmPreview.removeAttribute('src'); }
			$$('[data-video-src]', homeScreen).forEach(function (button) {
				button.setAttribute('data-video-src', film.src);
				button.setAttribute('data-video-poster', film.poster);
				button.setAttribute('data-video-title', film.title);
				button.setAttribute('aria-label', 'Watch ' + film.title);
			});
			var screenTitle = document.getElementById('home-screen-title');
			if (screenTitle) { screenTitle.textContent = film.title; }
			var screenCategory = document.getElementById('home-screen-category');
			if (screenCategory) { screenCategory.textContent = film.label; }
			var count = $('.theme-home-film-count strong', homeSection);
			if (count) { count.textContent = String(index + 1).padStart(2, '0'); }
			updateNeighbour('previous', (index + films.length - 1) % films.length);
			updateNeighbour('next', (index + 1) % films.length);
			if (filmAnnouncement) { filmAnnouncement.textContent = (index + 1) + ' / ' + films.length + ': ' + film.title + '.'; }
			if (ghost) { slideFilm(ghost, direction); }
		};
		$$('[data-film-step]', homeSection).forEach(function (button) {
			button.addEventListener('click', function () {
				var step = Number(button.getAttribute('data-film-step'));
				selectFilm(activeFilm + step, step);
			});
		});
		filmOptions.forEach(function (button, i) {
			button.addEventListener('click', function () { selectFilm(i); });
			button.addEventListener('keydown', function (e) {
				var next;
				if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { next = (i + 1) % films.length; }
				else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { next = (i + films.length - 1) % films.length; }
				else if (e.key === 'Home') { next = 0; }
				else if (e.key === 'End') { next = films.length - 1; }
				if (next !== undefined) {
					e.preventDefault();
					selectFilm(next);
					filmOptions[next].focus({ preventScroll: true });
				}
			});
		});
		filmStage.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') { filmSwipe = { x: e.clientX, y: e.clientY }; } });
		filmStage.addEventListener('pointerup', function (e) {
			if (!filmSwipe) { return; }
			var dx = e.clientX - filmSwipe.x;
			var dy = e.clientY - filmSwipe.y;
			filmSwipe = null;
			if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) {
				suppressWatchUntil = Date.now() + 400;
				var direction = dx < 0 ? 1 : -1;
				selectFilm(activeFilm + direction, direction);
			}
		});
		filmStage.addEventListener('pointercancel', function () { filmSwipe = null; });
		filmStage.addEventListener('click', function (e) {
			if (Date.now() < suppressWatchUntil) {
				e.preventDefault();
				e.stopPropagation();
				suppressWatchUntil = 0;
			}
		}, true);
		filmPicture.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { startFilmPreview(); } });
		filmPicture.addEventListener('pointerleave', stopFilmPreview);
		filmPicture.addEventListener('focus', function () {
			var keyboard = false;
			try { keyboard = filmPicture.matches(':focus-visible'); } catch (e) { keyboard = false; }
			if (keyboard) { startFilmPreview(); }
		});
		filmPicture.addEventListener('blur', stopFilmPreview);
		homeScreen.addEventListener('click', stopFilmPreview, true);
		if ('IntersectionObserver' in window) {
			var filmObserver = new IntersectionObserver(function (entries) { if (!entries[0].isIntersecting) { stopFilmPreview(); } }, { threshold: .15 });
			filmObserver.observe(filmPicture);
		}
		document.addEventListener('visibilitychange', function () { if (document.hidden) { stopFilmPreview(); } });
	}

	var reviewWall = $('.theme-home-review-notes');
	if (reviewWall && 'IntersectionObserver' in window) {
		var wallObserver = new IntersectionObserver(function (entries) {
			if (entries[0].isIntersecting) {
				reviewWall.classList.add('is-in-view');
				wallObserver.disconnect();
			}
		}, { threshold: .2 });
		wallObserver.observe(reviewWall);
	}

	var megaSearch = document.getElementById('mega-game-search');
	if (megaSearch) {
		var megaMenu = megaSearch.closest('.theme-games-megamenu');
		var megaGrid = $('.theme-mega-directory-grid', megaMenu);
		var megaLetters = $$('[data-mega-letter]', megaMenu);
		var megaScroll = $('.theme-mega-directory-scroll', megaMenu);
		var megaItems = $$('.theme-mega-directory-game', megaMenu);
		var megaEmpty = $('.theme-mega-directory-empty', megaMenu);
		var megaCount = document.getElementById('mega-game-count');
		var megaCountDefault = megaCount ? megaCount.textContent : '';
		var megaCountOf = megaCount ? (megaCount.getAttribute('data-count-of') || '%s of %s games') : '';
		var applyMegaFilter = function () {
			var terms = megaSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
			var shown = 0;
			megaItems.forEach(function (item) {
				var haystack = item.getAttribute('data-menu-search') + ' ' + item.getAttribute('data-menu-game');
				var hit = terms.every(function (term) { return haystack.indexOf(term) !== -1; });
				item.hidden = !hit;
				if (hit) { shown++; }
			});
			megaLetters.forEach(function (group) { group.hidden = !$('.theme-mega-directory-game:not([hidden])', group); });
			if (megaGrid) { megaGrid.hidden = shown === 0; }
			megaMenu.classList.toggle('is-searching', terms.length > 0);
			if (megaEmpty) { megaEmpty.hidden = shown > 0; }
			if (megaCount) {
				megaCount.textContent = terms.length ? megaCountOf.replace('%s', String(shown)).replace('%s', String(megaItems.length)) : megaCountDefault;
			}
			$$('[data-clear-game-search]', megaMenu).forEach(function (button) {
				if (button.closest('.theme-mega-search')) { button.hidden = megaSearch.value === ''; }
			});
			if (megaScroll) { megaScroll.scrollTop = 0; }
		};
		megaSearch.addEventListener('input', applyMegaFilter);
		megaMenu.addEventListener('click', function (e) {
			var clear = e.target.closest ? e.target.closest('[data-clear-game-search]') : null;
			if (clear) {
				megaSearch.value = '';
				applyMegaFilter();
				megaSearch.focus();
			}
		});
	}
	document.addEventListener('click', function (e) {
		var question = e.target.closest ? e.target.closest('.theme-faq-question') : null;
		if (!question) { return; }
		var item = question.closest('[data-faq-item]');
		var open = !item.classList.contains('is-open');
		$$('[data-faq-item].is-open', item.closest('[data-faq-list]') || document).forEach(function (other) { if (other !== item) { other.classList.remove('is-open'); var q = $('.theme-faq-question', other); if (q) { q.setAttribute('aria-expanded', 'false'); } } });
		item.classList.toggle('is-open', open);
		question.setAttribute('aria-expanded', String(open));
	});

	function faqReserve(list) {
		var items = $$('[data-faq-item]', list).filter(function (item) { return !item.hidden; });
		list.style.minHeight = '';
		if (!items.length) { return; }
		var tallest = 0, openHeight = 0;
		items.forEach(function (item) {
			var answer = $('.theme-faq-answer', item); var inner = answer ? answer.firstElementChild : null; if (!inner) { return; }
			var isOpen = item.classList.contains('is-open');
			tallest = Math.max(tallest, inner.scrollHeight + (isOpen ? 0 : 22));
			if (isOpen) { openHeight = answer.offsetHeight; }
		});
		list.style.minHeight = Math.ceil(list.offsetHeight - openHeight + tallest) + 'px';
	}

	function faqReserveAll() {
		$$('[data-faq-reserve]').forEach(faqReserve);
	}

	if ($('[data-faq-reserve]')) {
		faqReserveAll();
		if (document.fonts && document.fonts.ready) { document.fonts.ready.then(faqReserveAll); }
		var faqTimer; window.addEventListener('resize', function () { clearTimeout(faqTimer); faqTimer = setTimeout(faqReserveAll, 150); });
	}

	var dmaRail = $('[data-dma-rail]');
	if (dmaRail) {
		var dock = document.createElement('nav');
		dock.className = 'theme-dma-dock';
		dock.setAttribute('aria-label', dmaRail.getAttribute('aria-label') || '');
		dock.innerHTML = dmaRail.innerHTML;
		document.body.appendChild(dock);
		keepFocusInRow(dock, 56);
		var dockSections = $$('[data-dma-section]');
		var syncDockEdges = function () {
			var room = dock.scrollWidth - dock.clientWidth;
			var pos = Math.abs(dock.scrollLeft);
			dock.classList.toggle('has-more-start', room > 2 && pos > 2);
			dock.classList.toggle('has-more-end', room > 2 && pos < room - 2);
		};
		dock.addEventListener('scroll', syncDockEdges, { passive: true });
		var syncDock = function () {
			var rail = dmaRail.getBoundingClientRect();
			var lastSection = dockSections[dockSections.length - 1];
			var pastEnd = !!lastSection && lastSection.getBoundingClientRect().bottom < window.innerHeight - 100;
			var dockShown = (dmaRail.hidden || rail.bottom < 0) && !pastEnd && !!$('a:not([hidden])', dock);
			dock.classList.toggle('is-visible', dockShown);
			dock.inert = !dockShown;
			var current = null;
			dockSections.forEach(function (section) { if (section.getBoundingClientRect().top <= window.innerHeight * 0.4) { current = section; } });
			$$('a', dock).forEach(function (link) {
				var isCurrent = !!current && link.getAttribute('href') === '#' + current.id;
				if (isCurrent && !link.classList.contains('is-current') && dock.scrollWidth > dock.clientWidth) {
					var box = dock.getBoundingClientRect();
					var item = link.getBoundingClientRect();
					if (item.left < box.left || item.right > box.right) { dock.scrollLeft += item.left + item.width / 2 - (box.left + box.width / 2); }
				}
				link.classList.toggle('is-current', isCurrent);
			});
			syncDockEdges();
		};
		window.addEventListener('scroll', syncDock, { passive: true });
		window.addEventListener('resize', syncDock);
		dock.addEventListener('theme:dock-sync', syncDock);
		syncDock();
	}

	var storiesTrack = $('[data-stories-track]');
	if (storiesTrack) {
		var storiesButtons = $$('[data-stories-step]');
		var storiesDir = function () { return getComputedStyle(storiesTrack).direction === 'rtl' ? -1 : 1; };
		var storiesSync = function () {
			var max = storiesTrack.scrollWidth - storiesTrack.clientWidth - 2;
			var pos = Math.abs(storiesTrack.scrollLeft);
			storiesButtons.forEach(function (button) {
				var step = Number(button.getAttribute('data-stories-step'));
				button.disabled = step < 0 ? pos <= 2 : pos >= max;
			});
		};
		storiesButtons.forEach(function (button) {
			button.addEventListener('click', function () {
				var card = $('.theme-home-story-card', storiesTrack);
				var width = card ? card.getBoundingClientRect().width + 16 : storiesTrack.clientWidth;
				storiesTrack.scrollBy({ left: Number(button.getAttribute('data-stories-step')) * width * storiesDir(), behavior: 'smooth' });
			});
		});
		storiesTrack.addEventListener('scroll', storiesSync, { passive: true });
		window.addEventListener('resize', storiesSync);
		storiesSync();
	}

	document.addEventListener('change', function (e) {
		if (!e.target.matches || !e.target.matches('input[name="vr_rating"]')) { return; }
		var scope = e.target.closest('form') || document;
		var text = $('[data-star-text]', scope);
		if (text) { text.textContent = e.target.getAttribute('data-star-label') || ''; }
	});

	document.addEventListener('click', function (e) {
		var button = e.target.closest ? e.target.closest('[data-lookup-button]') : null;
		if (!button) { return; }
		var box = button.closest('[data-review-guest]');
		var form = button.closest('form');
		if (!box || !form) { return; }
		var message = $('[data-lookup-message]', box);
		var fail = function (reason) {
			button.disabled = false;
			if (message) { message.textContent = reason || box.getAttribute('data-find') || ''; }
		};
		var data = new FormData();
		data.append('vr_order', form.elements.vr_order ? form.elements.vr_order.value : '');
		data.append('vr_email', form.elements.vr_email ? form.elements.vr_email.value : '');
		data.append('csrfKey', form.elements.csrfKey ? form.elements.csrfKey.value : '');
		button.disabled = true;
		fetch(box.getAttribute('data-lookup-url'), { method: 'POST', body: data, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { return r.json(); }).then(function (json) {
			if (!json || json.error || !json.products || !json.products.length) { fail(json && json.error); return; }
			var select = $('[data-product-select]', box);
			var fixed = $('[data-product-fixed]', box);
			var wrap = $('[data-guest-product]', box);
			var preferred = box.getAttribute('data-preferred') || '';
			select.innerHTML = '';
			json.products.forEach(function (product) {
				var option = document.createElement('option');
				option.value = product.id;
				option.textContent = product.title;
				if (String(product.id) === preferred) { option.selected = true; }
				select.appendChild(option);
			});
			var single = json.products.length === 1;
			select.hidden = single;
			fixed.hidden = !single;
			if (single) { fixed.textContent = json.products[0].title; }
			wrap.hidden = false;
			button.hidden = true;
			button.disabled = false;
			if (message) { message.textContent = box.getAttribute('data-choose') || ''; }
		}).catch(function () { fail(); });
	});

	var reviewDialog = document.getElementById('theme-review-dialog');
	if (reviewDialog && reviewDialog.showModal) {
		var reviewBody = $('[data-review-dialog-body]', reviewDialog);
		var reviewRender = function (html) {
			var doc = new DOMParser().parseFromString(html, 'text/html');
			var sheet = doc.querySelector('.theme-sheet') || doc.querySelector('.theme-info-page') || doc.body;
			reviewBody.innerHTML = '';
			reviewBody.appendChild(sheet);
			reviewBody.classList.remove('is-loading');
			var field = $('select:not([hidden]), input:not([type="hidden"]):not([type="radio"]), textarea', reviewBody);
			if (field) { try { field.focus({ preventScroll: true }); } catch (err) {} }
		};
		var reviewLoad = function (url) {
			reviewBody.classList.add('is-loading');
			reviewBody.innerHTML = '';
			closePanel();
			closeDialogs();
			reviewDialog.showModal();
			document.body.classList.add('locked');
			fetch(url, { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { return r.text(); }).then(reviewRender).catch(function () { window.location.href = url; });
		};
		document.addEventListener('click', function (e) {
			var open = e.target.closest ? e.target.closest('[data-review-open]') : null;
			if (!open) { return; }
			e.preventDefault();
			reviewLoad(open.getAttribute('href'));
		});
		reviewDialog.addEventListener('submit', function (e) {
			var form = e.target.closest ? e.target.closest('form[data-review-form]') : null;
			if (!form) { return; }
			e.preventDefault();
			var submit = $('button[type="submit"]', form);
			if (submit) { submit.disabled = true; }
			fetch(form.action, { method: 'POST', body: new FormData(form), credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { return r.text(); }).then(reviewRender).catch(function () { if (submit) { submit.disabled = false; } });
		});
	}

	var memberBoard = $('[data-member-board]');
	if (memberBoard) {
		var memberFilter = $('[data-member-filter]', memberBoard);
		var memberView = $('[data-member-view]', memberBoard);
		var memberEmpty = $('[data-member-empty]', memberBoard);
		var filterMembers = function () {
			var q = memberFilter ? memberFilter.value.trim().toLowerCase() : '';
			var shown = 0;
			$$('[data-member-card]', memberBoard).forEach(function (card) {
				var match = q === '' || (card.getAttribute('data-search') || '').indexOf(q) !== -1;
				card.hidden = !match;
				if (match) { shown++; }
			});
			if (memberEmpty) { memberEmpty.hidden = q === '' || shown > 0; }
		};
		if (memberFilter) { memberFilter.addEventListener('input', filterMembers); }
		if (memberView) {
			memberView.addEventListener('change', function () {
				if (memberView.value && memberView.value !== window.location.href) { window.location.href = memberView.value; }
			});
		}
		new MutationObserver(filterMembers).observe(memberBoard, { childList: true, subtree: true });
	}
	var footerSky = $('.theme-footer');
	if (footerSky && !reduceMotion) {
		if ('IntersectionObserver' in window) {
			var skyObserver = new IntersectionObserver(function (entries) {
				footerSky.classList.toggle('is-visible', entries[0].isIntersecting && !document.hidden);
			}, { threshold: .02 });
			skyObserver.observe(footerSky);
			document.addEventListener('visibilitychange', function () {
				if (document.hidden) {
					footerSky.classList.remove('is-visible');
				} else {
					skyObserver.unobserve(footerSky);
					skyObserver.observe(footerSky);
				}
			});
		} else {
			footerSky.classList.add('is-visible');
		}
	}
	var chooseBlock = $('.theme-choose');
	if (chooseBlock && !reduceMotion) {
		if ('IntersectionObserver' in window) {
			new IntersectionObserver(function (entries) {
				chooseBlock.classList.toggle('is-visible', entries[0].isIntersecting);
			}, { threshold: .05 }).observe(chooseBlock);
		} else {
			chooseBlock.classList.add('is-visible');
		}
	}
	var copyFallback = function (value) {
		var area = document.createElement('textarea');
		area.value = value;
		area.setAttribute('readonly', '');
		area.style.position = 'fixed';
		area.style.top = '-1000px';
		document.body.appendChild(area);
		area.select();
		try { document.execCommand('copy'); } catch (err) {}
		document.body.removeChild(area);
	};
	document.addEventListener('click', function (e) {
		var button = e.target.closest ? e.target.closest('[data-copy]') : null;
		if (!button) { return; }
		var value = button.getAttribute('data-copy') || '';
		var done = function () {
			button.classList.add('is-copied');
			setTimeout(function () { button.classList.remove('is-copied'); }, 1800);
		};
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(value).then(done, function () { copyFallback(value); done(); });
		} else {
			copyFallback(value);
			done();
		}
	});

	var resultPoll = $('[data-result-poll]');
	if (resultPoll && window.fetch) {
		var pollUrl = resultPoll.getAttribute('data-result-poll');
		var pollMode = resultPoll.getAttribute('data-poll-mode');
		var pollDelays = [4000, 5000, 6000, 8000, 10000, 15000, 20000, 30000];
		var pollTries = 0;
		var pollUntil = Date.now() + 20 * 60 * 1000;
		var pollTimer = null;
		var pollLive = $('[data-poll-announce]');
		var pollSlow = function () {
			resultPoll.setAttribute('data-poll-state', 'slow');
			var text = pollMode === 'payment' ? $('[data-poll-text]', resultPoll) : pollLive;
			var slow = text ? text.getAttribute('data-poll-slow') : '';
			if (text && slow) { text.textContent = slow; }
			$$('.theme-pass-note', resultPoll).forEach(function (note) { if (pollLive && pollLive.getAttribute('data-poll-slow')) { note.textContent = pollLive.getAttribute('data-poll-slow'); } });
		};
		var pollNext = function () {
			if (Date.now() > pollUntil) { pollSlow(); return; }
			pollTimer = window.setTimeout(pollCheck, pollDelays[Math.min(pollTries++, pollDelays.length - 1)]);
		};
		var pollSwap = function (html) {
			var holder = document.createElement('div');
			holder.innerHTML = html;
			var arrived = false;
			$$('[data-pass]', holder).forEach(function (fresh) {
				var current = $('[data-pass="' + fresh.getAttribute('data-pass') + '"]', resultPoll);
				if (current && current.getAttribute('data-pass-keys') !== fresh.getAttribute('data-pass-keys')) {
					fresh.style.animation = 'none';
					current.parentNode.replaceChild(fresh, current);
					arrived = true;
				}
			});
			if (arrived && pollLive) { pollLive.textContent = pollLive.getAttribute('data-poll-announce') || ''; }
		};
		var pollCheck = function () {
			pollTimer = null;
			if (document.hidden) { return; }
			fetch(pollUrl, { credentials: 'same-origin', cache: 'no-store', headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' } }).then(function (r) {
				return r.ok ? r.json() : null;
			}).then(function (data) {
				if (!data) { pollSlow(); return; }
				if (pollMode === 'payment') {
					if (data.state && data.state !== 'gateway-pending') { window.location.reload(); return; }
					pollNext();
					return;
				}
				if (data.state === 'success' && typeof data.html === 'string' && data.html !== '') { pollSwap(data.html); }
				if (isOk(data.waiting)) { pollNext(); } else { resultPoll.removeAttribute('data-result-poll'); }
			}).catch(pollNext);
		};
		document.addEventListener('visibilitychange', function () {
			if (!document.hidden && !pollTimer && resultPoll.hasAttribute('data-result-poll') && resultPoll.getAttribute('data-poll-state') !== 'slow') { pollCheck(); }
		});
		pollNext();
	}

	var holdupOpener = null;
	var holdupFlagged = function (holdup) { return (holdup.getAttribute('data-flagged') || '').split(',').filter(Boolean); };
	var syncHoldup = function () {
		var holdup = $('[data-holdup]');
		if (!holdup || !holdup.hidden) { return; }
		var checked = $('input[name="payment_method"]:checked');
		if (checked && holdupFlagged(holdup).indexOf(checked.value) !== -1) { holdup.hidden = false; }
	};
	var closeHoldup = function () {
		var holdup = $('[data-holdup]');
		if (!holdup || holdup.hidden) { return; }
		var flagged = holdupFlagged(holdup);
		var checked = $('input[name="payment_method"]:checked');
		if (checked && flagged.indexOf(checked.value) !== -1) {
			var radios = $$('input[name="payment_method"]');
			for (var i = 0; i < radios.length; i++) {
				if (flagged.indexOf(radios[i].value) === -1) { radios[i].click(); break; }
			}
		}
		holdup.hidden = true;
		if (holdupOpener && document.contains(holdupOpener)) { holdupOpener.focus(); }
		holdupOpener = null;
		if (window.history && window.history.replaceState) {
			var cleaned = window.location.href.replace(/([?&])dsNeedsBilling=[^&]*(&?)/, function (m, sep, tail) { return tail ? sep : ''; }).replace(/[?&]$/, '');
			window.history.replaceState(null, '', cleaned);
		}
	};
	document.addEventListener('click', function (e) {
		var holdup = $('[data-holdup]');
		if (!holdup || holdup.hidden) { return; }
		if (e.target === holdup || (e.target.closest && e.target.closest('[data-holdup-close]'))) { closeHoldup(); }
	});
	document.addEventListener('click', function (e) {
		var held = e.target.closest ? e.target.closest('[data-held-method]') : null;
		var holdup = $('[data-holdup]');
		if (!held || !holdup || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) { return; }
		e.preventDefault();
		holdupOpener = held;
		holdup.hidden = false;
		var go = $('[data-holdup-go]', holdup);
		if (go) { go.focus(); }
	});
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeHoldup(); } });
	document.addEventListener('change', function (e) { if (e.target && e.target.name === 'payment_method') { syncHoldup(); } });
	syncHoldup();
	if ('MutationObserver' in window) {
		new MutationObserver(function () {
			var holdup = $('[data-holdup]');
			if (holdup && !holdup.getAttribute('data-holdup-synced')) {
				holdup.setAttribute('data-holdup-synced', '1');
				syncHoldup();
			}
		}).observe(document.body, { childList: true, subtree: true });
	}
	var checkoutBusy = function (form, busy) {
		form.classList.toggle('is-busy', busy);
		form.setAttribute('aria-busy', busy ? 'true' : 'false');
		$$('button[type="submit"]', form).forEach(function (button) {
			if (busy && !button.disabled) { button.disabled = true; button.setAttribute('data-busy-lock', '1'); }
			if (!busy && button.hasAttribute('data-busy-lock')) { button.disabled = false; button.removeAttribute('data-busy-lock'); }
		});
	};
	if ($('form.theme-checkout-form')) {
		document.addEventListener('submit', function (e) {
			var form = e.target.closest ? e.target.closest('form.theme-checkout-form') : null;
			if (form) { checkoutBusy(form, true); }
		});
		if (window.jQuery) {
			window.jQuery(document).on('ajaxComplete', function (e, xhr, settings) {
				if (!settings || (xhr && xhr.responseJSON && xhr.responseJSON.redirect)) { return; }
				$$('form.theme-checkout-form.is-busy').forEach(function (form) {
					if (settings.url === form.getAttribute('action')) { checkoutBusy(form, false); }
				});
			});
		}
		window.addEventListener('pageshow', function (e) {
			if (e.persisted) { $$('form.theme-checkout-form.is-busy').forEach(function (form) { checkoutBusy(form, false); }); }
		});
	}
	if ($('form.theme-payment-form') && window.jQuery && window.DOMParser && window.URL) {
		var payRefresh = 0;
		window.jQuery(document).on('ajaxComplete', function (e, xhr, settings) {
			if (!settings || !xhr || xhr.status !== 200 || !/[?&]controller=setdiscount(&|$)/.test(settings.url || '')) { return; }
			var ticket = ++payRefresh;
			var url = new URL(window.location.href);
			url.searchParams.set('_step', 'checkout_pay');
			url.hash = '';
			fetch(url.toString(), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
				return r.ok ? r.text() : '';
			}).then(function (html) {
				if (ticket !== payRefresh || html === '') { return; }
				var fresh = new DOMParser().parseFromString(html, 'text/html');
				if (!fresh.querySelector('form.theme-payment-form')) { return; }
				['.theme-checkout-mobile-summary > summary > strong', '.theme-checkout-mobile-summary > div', '.theme-checkout-order-items', '.theme-checkout-totals', '#paymentMethodSubmit'].forEach(function (selector) {
					var now = $(selector);
					var next = fresh.querySelector(selector);
					if (now && next) { now.innerHTML = next.innerHTML; }
				});
				var note = $('.theme-checkout-charge-note');
				var nextNote = fresh.querySelector('.theme-checkout-charge-note');
				var button = $('#paymentMethodSubmit');
				if (note && nextNote) {
					note.innerHTML = nextNote.innerHTML;
				} else if (note) {
					note.remove();
				} else if (nextNote && button) {
					button.insertAdjacentElement('afterend', document.importNode(nextNote, true));
				}
			}).catch(function () {});
		});
	}
	$$('[data-settings-tabs]').forEach(function (tabs) {
		var active = $('.is-active', tabs);
		if (active && tabs.scrollWidth > tabs.clientWidth) {
			var tabsBox = tabs.getBoundingClientRect();
			var activeBox = active.getBoundingClientRect();
			tabs.scrollLeft += (activeBox.left + activeBox.width / 2) - (tabsBox.left + tabsBox.width / 2);
		}
	});
	$$('[data-settings-tabs-bar]').forEach(function (bar) {
		var strip = $('[data-settings-tabs]', bar);
		var back = $('[data-tabs-step="-1"]', bar);
		var more = $('[data-tabs-step="1"]', bar);
		if (!strip || !back || !more) {
			return;
		}
		var links = $$('a', strip);
		var sync = function () {
			var room = strip.scrollWidth - strip.clientWidth;
			var offset = Math.abs(strip.scrollLeft);
			var focused = document.activeElement;
			back.hidden = room < 2 || offset < 2;
			more.hidden = room < 2 || offset > room - 2;
			if (focused === back && back.hidden) {
				(more.hidden ? links[0] : more).focus();
			} else if (focused === more && more.hidden) {
				(back.hidden ? links[links.length - 1] : back).focus();
			}
		};
		var step = function (direction) {
			var flip = getComputedStyle(strip).direction === 'rtl' ? -1 : 1;
			var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			strip.scrollBy({ left: direction * flip * Math.max(strip.clientWidth * 0.75, 140), behavior: still ? 'auto' : 'smooth' });
		};
		back.addEventListener('click', function () { step(-1); });
		more.addEventListener('click', function () { step(1); });
		strip.addEventListener('scroll', sync, { passive: true });
		if ('ResizeObserver' in window) {
			new ResizeObserver(sync).observe(strip);
		} else {
			window.addEventListener('resize', sync);
		}
		sync();
	});
	var authFilm = $('[data-auth-film]');
	if (authFilm && window.matchMedia('(min-width: 1001px) and (prefers-reduced-motion: no-preference)').matches) {
		var showAuthStill = function () {
			var still = $('.theme-auth-still', authFilm.parentNode);
			if (!still || authFilm.classList.contains('is-playing')) { return; }
			still.addEventListener('load', function () { still.classList.add('is-shown'); }, { once: true });
			$$('source', still.parentNode).forEach(function (source) { source.remove(); });
		};
		var playAuthFilm = function () {
			authFilm.addEventListener('playing', function () { authFilm.classList.add('is-playing'); }, { once: true });
			authFilm.addEventListener('error', showAuthStill, { once: true });
			authFilm.src = authFilm.getAttribute('data-auth-film');
			var started = authFilm.play();
			if (started && started.catch) { started.catch(showAuthStill); }
		};
		if (document.readyState === 'complete') { playAuthFilm(); } else { window.addEventListener('load', playAuthFilm, { once: true }); }
	}
	var promo = $('[data-promo]');
	if (promo) {
		var promoSearch = $('[data-promo-search]', promo);
		var promoGroups = $$('[data-promo-group]', promo);
		var promoEmpty = $('[data-promo-empty]', promo);
		var promoGame = '';
		var promoApply = function () {
			var q = promoSearch ? promoSearch.value.trim().toLowerCase() : '';
			var shown = 0;
			promoGroups.forEach(function (group) {
				var groupShown = 0;
				var inGame = !promoGame || group.getAttribute('data-promo-group') === promoGame;
				$$('[data-promo-name]', group).forEach(function (item) {
					var hit = inGame && (!q || (item.getAttribute('data-promo-name') || '').indexOf(q) !== -1);
					item.hidden = !hit;
					groupShown += hit ? 1 : 0;
				});
				group.hidden = !groupShown;
				shown += groupShown;
			});
			if (promoEmpty) { promoEmpty.hidden = shown > 0; }
		};
		if (promoSearch) { promoSearch.addEventListener('input', promoApply); }
		$$('[data-promo-filter]', promo).forEach(function (btn) {
			btn.addEventListener('click', function () {
				promoGame = btn.getAttribute('data-promo-filter') || '';
				$$('[data-promo-filter]', promo).forEach(function (other) { other.setAttribute('aria-pressed', String(other === btn)); });
				promoApply();
			});
		});
	}
	var guideSections = $$('[data-guide-section]');
	var guideLinks = $$('[data-guide-toc]');
	var guideToc = $('.theme-guide-nav details');
	if (guideToc && guideLinks.length > 6 && matchMedia('(max-width: 760px)').matches) {
		guideToc.open = false;
	}
	if (guideSections.length && guideLinks.length && 'IntersectionObserver' in window) {
		var guideSpy = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (!entry.isIntersecting) { return; }
				guideLinks.forEach(function (link) {
					link.setAttribute('aria-current', link.hash === '#' + entry.target.id ? 'location' : 'false');
				});
			});
		}, { rootMargin: '-100px 0px -65% 0px' });
		guideSections.forEach(function (section) { guideSpy.observe(section); });
	}
	var guideVideo = document.getElementById('guide-gameplay');
	var guidePlay = $('[data-guide-play]');
	if (guideVideo && guidePlay) {
		var guidePlayer = guideVideo.closest('.theme-guide-player');
		guideVideo.addEventListener('play', function () { guidePlayer.classList.add('is-playing'); });
		guideVideo.addEventListener('ended', function () { guidePlayer.classList.remove('is-playing'); });
		guidePlay.addEventListener('click', function () {
			var started = guideVideo.play();
			if (started && started.catch) {
				started.catch(function () {
					guideVideo.controls = true;
					guidePlay.hidden = true;
				});
			}
		});
	}
	var discordPrompt = $('[data-discord-prompt]');
	if (discordPrompt) {
		var discordTimer = null;
		var discordShown = false;
		var discordBusy = function () {
			return !!$('dialog[open]') || !!$('[data-nav-backdrop].is-open');
		};
		var discordShow = function () {
			if (discordShown) { return; }
			if (discordBusy()) { discordWait(); return; }
			discordShown = true;
			discordPrompt.hidden = false;
			requestAnimationFrame(function () {
				requestAnimationFrame(function () { discordPrompt.classList.add('is-in'); });
			});
		};
		var discordWait = function () {
			clearTimeout(discordTimer);
			if (!discordShown) { discordTimer = setTimeout(discordShow, 4000); }
		};
		['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (type) {
			window.addEventListener(type, discordWait, { passive: true });
		});
		discordWait();
		var discordDismiss = function (choice) {
			if (discordPrompt.contains(document.activeElement)) { document.activeElement.blur(); }
			discordPrompt.classList.remove('is-in');
			setTimeout(function () { discordPrompt.hidden = true; }, reduceMotion ? 0 : 420);
			var body = new FormData();
			body.append('csrfKey', discordPrompt.getAttribute('data-csrf'));
			body.append('choice', choice);
			fetch(discordPrompt.getAttribute('data-dismiss-url'), { method: 'POST', body: body, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).catch(function () {});
		};
		discordPrompt.addEventListener('click', function (e) {
			var button = e.target.closest('[data-discord-dismiss]');
			if (button) { discordDismiss(button.getAttribute('data-discord-dismiss')); }
		});
		document.addEventListener('keydown', function (e) {
			if (e.key !== 'Escape' || !discordShown || discordPrompt.hidden || $('dialog[open]')) { return; }
			var active = document.activeElement;
			if (active && active !== document.body && !discordPrompt.contains(active)) { return; }
			discordDismiss('later');
		});
	}

	var topup = $('[data-topup]');
	if (topup) {
		var topupInput = $('[data-topup-input]', topup);
		var topupPicks = $$('input[name="pick"]', topup);
		var topupGo = $('[type="submit"]', topup);
		var topupDecimals = parseInt(topup.getAttribute('data-decimals') || '2', 10);
		var topupUnit = Math.pow(10, topupDecimals);
		var topupTiers = [];
		try { topupTiers = JSON.parse(topup.getAttribute('data-tiers') || '[]'); } catch (err) { topupTiers = []; }
		var topupMoney;
		try {
			topupMoney = new Intl.NumberFormat(topup.getAttribute('data-locale') || undefined, { style: 'currency', currency: topup.getAttribute('data-currency'), minimumFractionDigits: topupDecimals, maximumFractionDigits: topupDecimals });
		} catch (err) {
			topupMoney = { format: function (value) { return value.toFixed(topupDecimals); } };
		}
		var topupApprox = null;
		var approxCurrency = topup.getAttribute('data-approx-currency');
		if (approxCurrency) {
			try {
				var approxDecimals = parseInt(topup.getAttribute('data-approx-decimals') || '2', 10);
				topupApprox = {
					factor: parseFloat(topup.getAttribute('data-approx-factor') || '0'),
					unit: Math.pow(10, parseInt(topup.getAttribute('data-approx-places') || '2', 10)),
					pattern: topup.getAttribute('data-approx-format') || '%1$s (%2$s)',
					money: new Intl.NumberFormat(topup.getAttribute('data-locale') || undefined, { style: 'currency', currency: approxCurrency, minimumFractionDigits: approxDecimals, maximumFractionDigits: approxDecimals })
				};
			} catch (err) { topupApprox = null; }
		}
		var topupText = function (minor) {
			var text = topupMoney.format(minor / topupUnit);
			if (!topupApprox || !(topupApprox.factor > 0)) { return text; }
			var local = Math.round((minor / topupUnit) * topupApprox.factor * topupApprox.unit) / topupApprox.unit;
			var approx = '≈ ' + topupApprox.money.format(local);
			return topupApprox.pattern.split('%1$s').join(text).split('%2$s').join(approx);
		};
		var topupMinor = function (text) {
			var clean = String(text || '').replace(/\s/g, '').replace(',', '.');
			if (!/^\d{1,9}(\.\d+)?$/.test(clean)) { return null; }
			return Math.round(parseFloat(clean) * topupUnit);
		};
		var topupUpdate = function () {
			var minor = topupInput ? topupMinor(topupInput.value) : null;
			if (minor === null) {
				var picked = topupPicks.filter(function (radio) { return radio.checked; })[0];
				minor = picked ? topupMinor(picked.value) : null;
			}
			var percent = 0;
			topupTiers.forEach(function (tier) { if (minor !== null && minor >= tier.from) { percent = tier.percent; } });
			var bonus = minor === null ? 0 : Math.floor(minor * percent / 100);
			var pay =$('[data-topup-pay]', topup);
			var get = $('[data-topup-get]', topup);
			var bonusRow = $('[data-topup-bonus-row]', topup);
			if (pay) { pay.textContent = minor === null ? '–' : topupText(minor); }
			if (get) { get.textContent = minor === null ? '–' : topupText(minor + bonus); }
			if (bonusRow) {
				bonusRow.hidden = bonus < 1;
				$('[data-topup-bonus]', bonusRow).textContent = '+' + topupText(bonus);
			}
			$$('[data-topup-tier]').forEach(function (row) {
				row.classList.toggle('is-active', percent > 0 && parseFloat(row.getAttribute('data-percent')) === percent);
			});
		};
		if (topupInput) {
			topupInput.addEventListener('input', function () {
				if (topupInput.value.trim() !== '') { topupPicks.forEach(function (radio) { radio.checked = false; }); }
				topupUpdate();
			});
		}
		topupPicks.forEach(function (radio) {
			radio.addEventListener('change', function () {
				if (topupInput) { topupInput.value = ''; }
				topupUpdate();
			});
		});
		topup.addEventListener('submit', function () {
			if (topupGo) { topupGo.classList.add('is-busy'); topupGo.setAttribute('aria-busy', 'true'); }
		});
		window.addEventListener('pageshow', function () {
			if (topupGo) { topupGo.classList.remove('is-busy'); topupGo.removeAttribute('aria-busy'); }
		});
		topupUpdate();
	}

	var announceBar = $('[data-announce]');
	if (announceBar && !announceBar.hidden) {
		var announceWords = {};
		try { announceWords = JSON.parse(announceBar.getAttribute('data-announce-words') || '{}'); } catch (err) {}
		var announceStatus = $('[data-announce-status]', announceBar);
		var announceRotating = announceBar.getAttribute('data-announce-mode') === 'rotate' && !reduceMotion;
		var announceItems = function () { return $$('.theme-announce-item', announceBar); };
		var announceActive = function () {
			var items = announceItems();
			for (var i = 0; i < items.length; i++) { if (items[i].classList.contains('is-active')) { return i; } }
			return 0;
		};
		var announceSay = function (text) {
			if (!announceStatus || !text) { return; }
			announceStatus.textContent = '';
			setTimeout(function () { announceStatus.textContent = text; }, 60);
		};
		var announceWord = function (key, value) { return (announceWords[key] || '%s').split('%s').join(String(value)); };
		var announceFit = function () {
			announceItems().forEach(function (item) {
				var text = $('[data-announce-text]', item);
				var more = $('[data-announce-expand]', item);
				if (!text || !more || item.classList.contains('is-expanded')) { return; }
				more.hidden = text.scrollHeight <= text.clientHeight + 1;
			});
		};
		var announcePaused = function () {
			if ($('.theme-announce-item.is-expanded', announceBar)) { announceBar.setAttribute('data-announce-paused', ''); } else { announceBar.removeAttribute('data-announce-paused'); }
		};
		var announceShow = function (index) {
			var items = announceItems();
			if (!items.length) { return null; }
			var target = items[((index % items.length) + items.length) % items.length];
			items.forEach(function (item) { item.classList.toggle('is-active', item === target); });
			return target;
		};
		var announceStop = function () {
			announceRotating = false;
			announceBar.removeAttribute('data-announce-run');
		};
		var announceRemove = function (item, focusNext) {
			var items = announceItems();
			var index = items.indexOf(item);
			var rest = items.filter(function (other) { return other !== item; });
			if (!rest.length) {
				announceStop();
				announceBar.classList.add('is-leaving');
				setTimeout(function () { announceBar.hidden = true; }, reduceMotion ? 0 : 200);
				if (focusNext) {
					var after = $('.theme-header a[href], .theme-header button, #ipsLayout_mainArea a[href]');
					if (after) { after.focus(); }
				}
				return;
			}
			var wasActive = item.classList.contains('is-active');
			item.parentNode.removeChild(item);
			if (rest.length === 1) {
				announceStop();
				announceBar.setAttribute('data-announce-mode', 'single');
			}
			var shown = wasActive ? announceShow(index) : null;
			if (focusNext) {
				var nextClose = $('[data-announce-dismiss]', shown || rest[Math.min(index, rest.length - 1)]);
				if (nextClose) { nextClose.focus(); }
			}
			announcePaused();
			announceFit();
		};
		var announceExpand = function (item) {
			var toggle = $('[data-announce-expand]', item);
			var open = !item.classList.contains('is-expanded');
			item.classList.toggle('is-expanded', open);
			if (toggle) { toggle.setAttribute('aria-expanded', open ? 'true' : 'false'); }
			announcePaused();
			if (!open) { announceFit(); }
		};
		var announceTick = function () {
			var now = Date.now() / 1000;
			announceItems().forEach(function (item) {
				var expires = Number(item.getAttribute('data-announce-expires')) || 0;
				if (expires && expires <= now) { announceRemove(item, false); return; }
				var pill = $('[data-announce-countdown]', item);
				if (!pill) { return; }
				var left = Number(pill.getAttribute('data-announce-countdown')) - now;
				if (left <= 0) { pill.parentNode.removeChild(pill); return; }
				var days = Math.floor(left / 86400), hours = Math.floor((left % 86400) / 3600), minutes = Math.max(1, Math.floor((left % 3600) / 60));
				var span = days > 0 ? announceWord('d', days) + ' ' + announceWord('h', hours) : (hours > 0 ? announceWord('h', hours) + ' ' + announceWord('m', minutes) : announceWord('m', minutes));
				var label = $('[data-announce-left]', pill);
				var text = announceWord('ends', span);
				if (label && label.textContent !== text) { label.textContent = text; }
			});
		};
		announceBar.addEventListener('click', function (e) {
			var target = e.target.closest ? e.target : e.target.parentNode;
			var close = target.closest('[data-announce-dismiss]');
			if (close) {
				var dismissed = close.closest('.theme-announce-item');
				var id = dismissed.getAttribute('data-announcement');
				var until = new Date(Date.now() + (Number(announceBar.getAttribute('data-announce-days')) || 7) * 86400000).toUTCString();
				if (window.ips && ips.utils && ips.utils.cookie) {
					ips.utils.cookie.set('announcement_' + id, true, until);
				} else {
					document.cookie = announceBar.getAttribute('data-announce-prefix') + id + '=true; expires=' + until + '; path=/' + (location.protocol === 'https:' ? '; secure' : '');
				}
				announceRemove(dismissed, e.detail === 0 || document.activeElement === close);
				announceSay(announceWords.dismissed);
				return;
			}
			var step = target.closest('[data-announce-step]');
			if (step) {
				announceStop();
				var shown = announceShow(announceActive() + Number(step.getAttribute('data-announce-step')));
				var shownText = shown ? $('[data-announce-text]', shown) : null;
				if (shownText) { announceSay(shownText.textContent.trim()); }
				announceFit();
				return;
			}
			var chip = target.closest('[data-announce-copy]');
			if (chip) {
				var code = $('[data-announce-code]', chip);
				if (!chip.hasAttribute('data-announce-shown')) { chip.setAttribute('data-announce-shown', code.textContent); }
				chip.style.minWidth = chip.offsetWidth + 'px';
				code.textContent = announceWords.copied || code.textContent;
				announceSay((announceWords.copied || '') + ' ' + chip.getAttribute('data-copy'));
				clearTimeout(chip.announceTimer);
				chip.announceTimer = setTimeout(function () {
					code.textContent = chip.getAttribute('data-announce-shown');
					chip.style.minWidth = '';
				}, 1800);
				return;
			}
			var expand = target.closest('[data-announce-expand]');
			var text = target.closest('[data-announce-text]');
			var holder = (expand || text) ? (expand || text).closest('.theme-announce-item') : null;
			if (holder && (expand || !holder.classList.contains('has-link'))) {
				var toggle = $('[data-announce-expand]', holder);
				if (toggle && !toggle.hidden) { announceExpand(holder); }
			}
		});
		announceBar.addEventListener('animationend', function (e) {
			if (e.animationName !== 'theme-announce-timer' || !announceRotating) { return; }
			announceShow(announceActive() + 1);
		});
		var announceTouch = null;
		announceBar.addEventListener('touchstart', function (e) {
			announceTouch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
		}, { passive: true });
		announceBar.addEventListener('touchend', function (e) {
			if (!announceTouch || announceBar.getAttribute('data-announce-mode') !== 'rotate' || !e.changedTouches.length) { return; }
			var dx = e.changedTouches[0].clientX - announceTouch.x;
			var dy = e.changedTouches[0].clientY - announceTouch.y;
			announceTouch = null;
			if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) { return; }
			announceStop();
			var rtl = document.documentElement.getAttribute('dir') === 'rtl';
			announceShow(announceActive() + ((dx < 0) !== rtl ? 1 : -1));
			announceFit();
		}, { passive: true });
		if (announceRotating) { announceBar.setAttribute('data-announce-run', ''); }
		announceFit();
		announceTick();
		setInterval(announceTick, 15000);
		window.addEventListener('resize', announceFit, { passive: true });
		if (document.fonts && document.fonts.ready) { document.fonts.ready.then(announceFit); }
	}

	var alertToast = null;
	var alertToastTimer = 0;
	var alertNotice = function (text) {
		if (!alertToast) {
			alertToast = document.createElement('div');
			alertToast.className = 'toast';
			alertToast.setAttribute('role', 'alert');
			document.body.appendChild(alertToast);
		}
		clearTimeout(alertToastTimer);
		alertToast.textContent = '';
		alertToastTimer = setTimeout(function () {
			alertToast.textContent = text;
			alertToast.classList.add('visible');
			alertToastTimer = setTimeout(function () {
				alertToast.classList.remove('visible');
				alertToastTimer = setTimeout(function () { alertToast.textContent = ''; }, 300);
			}, 5000);
		}, 50);
	};
	$$('form[data-alert-form]').forEach(function (alertForm) {
		alertForm.addEventListener('submit', function (e) {
			e.preventDefault();
			var trigger = e.submitter && e.submitter.form === alertForm ? e.submitter : null;
			if (trigger && trigger.getAttribute('aria-disabled') === 'true') { return; }
			var box = alertForm.id ? $('[data-restock="' + alertForm.id + '"]') : null;
			var line = box ? $('[data-restock-msg]', box) : null;
			var say = function (text, bad) {
				if (!line) {
					if (bad && text) { alertNotice(text); }
					return;
				}
				line.textContent = text || '';
				line.hidden = !text;
				line.classList.toggle('is-error', !!bad);
			};
			var body = new FormData(alertForm);
			if (trigger && trigger.name) { body.append(trigger.name, trigger.value); }
			if (trigger) { trigger.setAttribute('aria-disabled', 'true'); }
			fetch(alertForm.action, { method: 'POST', body: body, credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (r) { return r.json(); }).then(function (result) {
				if (!result || !isOk(result.ok)) { say((result && result.error) || alertForm.getAttribute('data-error') || (typeof result === 'string' ? result : ''), true); return; }
				if (trigger && trigger.name) {
					var on = isOk(result.on);
					var id = trigger.value.split(':')[1];
					Array.prototype.forEach.call(alertForm.elements, function (control) {
						if (control.name !== trigger.name || control.value.split(':')[1] !== id) { return; }
						control.value = (on ? 'off:' : 'on:') + id;
						control.setAttribute('aria-pressed', on ? 'true' : 'false');
						var label = control.getAttribute(on ? 'data-label-on' : 'data-label-off');
						var text = $('span', control);
						if (label && text) { text.textContent = label; }
					});
					var state = box ? $('[data-restock-state]', box) : null;
					if (state) { state.hidden = !on; }
					say(state ? '' : result.message, false);
					return;
				}
				if (box) {
					$$('.theme-restock-guest, .theme-restock-plans', box).forEach(function (part) { part.hidden = true; });
				}
				say(result.message, false);
			}).catch(function () {
				say(alertForm.getAttribute('data-error'), true);
			}).then(function () {
				if (!trigger) { return; }
				trigger.removeAttribute('aria-disabled');
				if (!trigger.offsetParent && line && !line.hidden && (document.activeElement === document.body || document.activeElement === trigger)) {
					line.tabIndex = -1;
					line.focus();
				}
			});
		});
	});
})();

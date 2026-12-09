(() => {
  'use strict';

  const loginForm = document.querySelector('form[data-form="login"]');
  const registerForm = document.querySelector('form[data-form="register"]');

  const showAlert = (form, msg, type = 'error') => {
    let box = form.querySelector('.cs-auth-alert');
    if (!box) {
      box = document.createElement('div');
      box.className = 'cs-auth-alert';
      form.insertBefore(box, form.firstChild);
    }
    box.className = `cs-auth-alert is-${type}`;
    box.textContent = msg;
    box.hidden = false;
  };

  // Inject clean alert styles matching SlickCheats theme
  const st = document.createElement('style');
  st.textContent = `
    .cs-auth-alert {
      padding: 12px 14px;
      border-radius: 12px;
      font-size: 13.5px;
      line-height: 1.45;
      margin-bottom: 14px;
      font-weight: 500;
    }
    .cs-auth-alert.is-error {
      background: rgba(232, 86, 61, .12);
      border: 1px solid rgba(232, 86, 61, .38);
      color: #ff9c8c;
    }
    .cs-auth-alert.is-ok {
      background: rgba(52, 211, 153, .12);
      border: 1px solid rgba(52, 211, 153, .38);
      color: #5eead4;
    }
    .theme-auth input:not([type="checkbox"]):not([type="radio"]) {
      max-width: none !important;
      width: 100% !important;
    }
  `;
  document.head.appendChild(st);

  // If already logged in, show quick redirect notice or go straight to /account/
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then((r) => r.ok ? r.json() : null)
    .then((d) => {
      if (d && d.authenticated && (loginForm || registerForm)) {
        window.location.href = '/account/';
      }
    })
    .catch(() => {});

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = loginForm.querySelector('button[type="submit"]');
      const email = (loginForm.querySelector('#auth')?.value || '').trim();
      const password = loginForm.querySelector('#password')?.value || '';

      if (!email || !password) {
        showAlert(loginForm, 'Please enter your email and password.');
        return;
      }

      const origHtml = btn ? btn.innerHTML : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Signing in...'; }

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showAlert(loginForm, data.error || 'Invalid email or password.');
          if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
          return;
        }
        showAlert(loginForm, `Welcome back, ${data.user.username}! Redirecting...`, 'ok');
        const next = new URLSearchParams(window.location.search).get('next');
        setTimeout(() => {
          window.location.href = (next && next.startsWith('/')) ? next : '/account/';
        }, 450);
      } catch {
        showAlert(loginForm, 'Network error. Please try again.');
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = registerForm.querySelector('button[type="submit"]');
      const username = (registerForm.querySelector('#elInput_username')?.value || '').trim();
      const email = (registerForm.querySelector('#elInput_email_address')?.value || '').trim();
      const password = registerForm.querySelector('#elInput_password')?.value || '';
      const confirm = registerForm.querySelector('#elInput_password_confirm')?.value || '';
      const agreed = registerForm.querySelector('input[name="reg_agreed_terms_checkbox"]');

      if (!username || username.length < 2) {
        showAlert(registerForm, 'Display name must be at least 2 characters.');
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAlert(registerForm, 'Please enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        showAlert(registerForm, 'Password must be at least 6 characters.');
        return;
      }
      if (password !== confirm) {
        showAlert(registerForm, 'Passwords do not match.');
        return;
      }
      if (agreed && !agreed.checked) {
        showAlert(registerForm, 'Please agree to the Terms of Use and Privacy Policy.');
        return;
      }

      const origHtml = btn ? btn.innerHTML : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Creating account...'; }

      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ username, email, password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showAlert(registerForm, data.error || 'Could not create account.');
          if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
          return;
        }
        showAlert(registerForm, 'Account created! Signing you in...', 'ok');
        setTimeout(() => {
          window.location.href = '/account/';
        }, 450);
      } catch {
        showAlert(registerForm, 'Network error. Please try again.');
        if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
      }
    });
  }
})();

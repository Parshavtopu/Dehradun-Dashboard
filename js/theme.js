/* Uses the light or dark look chosen on the dashboard. Dark until a choice is made. */
(function () { var v = null; try { v = JSON.parse(localStorage.getItem('ddn.dark')); } catch (e) { /* private window */ } document.body.classList.toggle('dark', v !== 0); })();

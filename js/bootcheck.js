// If the game did not start (very old browser), show the "please use Safari or Chrome" note.
setTimeout(function () { if (!window.__egBooted) { var u = document.getElementById('unsupported'); if (u) u.hidden = false; } }, 9000);

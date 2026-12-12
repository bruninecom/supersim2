'use strict';
/*
 * Resend — envio de email transacional.
 * Docs: https://resend.com/docs/api-reference/emails/send-email
 * Env:  RESEND_API_KEY  (re_xxxx...)
 *       RESEND_FROM     (ex: "SuperSim <noreply@supersim.com.br>")
 */

var RESEND_URL = 'https://api.resend.com/emails';

function key()  { return String(process.env.RESEND_API_KEY || '').trim(); }
function from() { return String(process.env.RESEND_FROM || 'SuperSim <noreply@supersim.com.br>').trim(); }

function enabled() { return !!key(); }

/*
 * Envia um email via Resend.
 * opts = { to, subject, html, replyTo? }
 * Retorna { httpStatus, id?, error? }
 */
async function send(opts) {
  if (!enabled()) throw new Error('RESEND_API_KEY não configurada');

  var body = {
    from:    opts.from || from(),
    to:      Array.isArray(opts.to) ? opts.to : [opts.to],
    subject: opts.subject,
    html:    opts.html,
  };
  if (opts.replyTo) body.reply_to = opts.replyTo;

  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 10000);
  try {
    var resp = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    var json = await resp.json().catch(function () { return {}; });
    return { httpStatus: resp.status, id: json.id || null, error: json.message || json.name || null };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { enabled: enabled, send: send, from: from };

'use strict';
/* Template HTML do email de recuperação de Pix pendente. */

function buildHtml(opts) {
  /* opts = { nome, valor, link, logoUrl? } */
  var nome  = String(opts.nome  || 'Cliente').split(' ')[0];
  var valor = Number(opts.valor || 0).toFixed(2).replace('.', ',');
  var link  = String(opts.link  || '');
  var logo  = opts.logoUrl || '';

  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conclua seu pagamento</title></head><body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif">'
    + '<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px">'
    + '<tr><td align="center">'
    + '<table width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,.08)">'

    // Header laranja
    + '<tr><td style="background:linear-gradient(135deg,#E0850C,#A85A08);padding:28px 32px;text-align:center">'
    + (logo ? '<img src="' + esc(logo) + '" height="36" alt="SuperSim" style="margin-bottom:12px;display:block;margin-left:auto;margin-right:auto">' : '')
    + '<div style="font-size:28px;margin-bottom:4px">⏳</div>'
    + '<h1 style="margin:0;color:#fff;font-size:20px;font-weight:800">Seu Pix ainda está pendente</h1>'
    + '<p style="margin:6px 0 0;color:rgba(255,255,255,.85);font-size:14px">Finalize agora e garanta seu acesso</p>'
    + '</td></tr>'

    // Corpo
    + '<tr><td style="padding:28px 32px">'
    + '<p style="margin:0 0 16px;font-size:16px;color:#374151">Olá, <b>' + esc(nome) + '</b>!</p>'
    + '<p style="margin:0 0 20px;font-size:15px;color:#6b7280;line-height:1.6">Identificamos que você iniciou um pagamento via Pix de <b style="color:#374151">R$ ' + esc(valor) + '</b>, mas ele ainda não foi concluído.</p>'

    // Card de valor
    + '<div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:16px 20px;margin-bottom:24px;text-align:center">'
    + '<div style="font-size:13px;color:#92400e;text-transform:uppercase;letter-spacing:.8px;margin-bottom:4px">Valor pendente</div>'
    + '<div style="font-size:30px;font-weight:800;color:#92400e">R$ ' + esc(valor) + '</div>'
    + '</div>'

    // CTA
    + '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding-bottom:24px">'
    + '<a href="' + esc(link) + '" style="display:inline-block;background:linear-gradient(135deg,#E0850C,#A85A08);color:#fff;text-decoration:none;font-size:16px;font-weight:800;padding:16px 36px;border-radius:10px;letter-spacing:.3px">Concluir pagamento via Pix →</a>'
    + '</td></tr></table>'

    + '<p style="margin:0 0 8px;font-size:13px;color:#9ca3af;text-align:center">Ou copie o link abaixo:</p>'
    + '<div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:10px 14px;word-break:break-all;font-size:12px;color:#6b7280;text-align:center">' + esc(link) + '</div>'

    + '<hr style="border:0;border-top:1px solid #f3f4f6;margin:24px 0">'
    + '<p style="margin:0;font-size:12px;color:#9ca3af;line-height:1.6;text-align:center">Este link é válido por <b>24 horas</b>. Após esse prazo, basta acessar nosso site novamente.<br>Dúvidas? Responda este email.</p>'
    + '</td></tr>'

    // Footer
    + '<tr><td style="background:#f9fafb;padding:16px 32px;text-align:center">'
    + '<p style="margin:0;font-size:11px;color:#9ca3af">© SuperSim · Pagamento 100% seguro via PIX</p>'
    + '</td></tr>'

    + '</table>'
    + '</td></tr></table>'
    + '</body></html>';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

module.exports = { buildHtml: buildHtml };

'use strict';
/*
 * GET /api/pendentes  (requer cookie de autenticação do painel)
 * Lista pedidos PIX com status=pending, opcionalmente enriquecidos com
 * dados do cliente vindos da VoguePay (nome, telefone).
 *
 * Query: ?enrich=1   — busca cliente na VoguePay (mais lento, faz N chamadas)
 *        ?limit=50   — máximo de pedidos (padrão 100, máx 200)
 *        ?days=30    — janela em dias (padrão 60)
 */
var db    = require('./_lib/dash-db');
var auth  = require('./_lib/dash-auth');
var gw    = require('./_lib/voguepay');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  // Exige autenticação de painel
  if (!auth.currentUser(req)) {
    return res.status(401).json({ success: false, error: 'Não autorizado.' });
  }

  if (!db.enabled()) {
    return res.status(503).json({ success: false, error: 'Banco não configurado.' });
  }

  var q   = req.query || {};
  var lim = Math.min(Number(q.limit) || 100, 200);
  var days = Number(q.days) || 60;
  var enrich = q.enrich === '1' || q.enrich === 'true';

  var since = new Date(Date.now() - days * 86400000).toISOString();

  try {
    var rows = await db.select(
      'ss_orders',
      'status=eq.pending&method=eq.pix&test=eq.false' +
      '&ts=gte.' + encodeURIComponent(since) +
      '&order=ts.desc' +
      '&limit=' + lim +
      '&select=id,up_key,product,amount,first_name,city,state,source,utm,ts'
    );

    if (!rows || !rows.length) {
      return res.status(200).json({ success: true, total: 0, orders: [] });
    }

    // Enriquecer com dados do cliente via VoguePay (opcional, limitado a 30 por vez)
    var orders = rows;
    if (enrich) {
      var limit30 = rows.slice(0, 30);
      var enriched = await Promise.all(limit30.map(async function (row) {
        try {
          var r = await gw.getTransaction(row.id);
          var customer = (r.raw && r.raw.customer) || {};
          // VoguePay armazena emails em array: [{email}]
          var email = customer.email || (Array.isArray(customer.emails) && customer.emails[0] && customer.emails[0].email) || '';
          return Object.assign({}, row, {
            customer_name:  customer.name  || row.first_name || '',
            customer_phone: customer.phone || '',
            customer_email: email,
            vg_status:      (r.raw && r.raw.status) || 'unknown',
          });
        } catch (e) {
          return Object.assign({}, row, { customer_name: row.first_name || '', customer_phone: '', customer_email: '', vg_status: 'error' });
        }
      }));
      orders = enriched.concat(rows.slice(30));
    }

    return res.status(200).json({ success: true, total: orders.length, orders: orders });

  } catch (e) {
    console.error('[api/pendentes]', e && e.message);
    return res.status(500).json({ success: false, error: 'Erro interno.' });
  }
};

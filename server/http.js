export const GRAPH = 'https://graph.facebook.com/v26.0';
export const LINKEDIN_VERSION = process.env.LINKEDIN_VERSION || '202611';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// final : appel qui met le post en ligne. Si la réponse se perd, on ne sait pas s'il est parti.
export async function call(url, opt = {}, final = false, ms = 45000) {
  let r, t; try { r = await fetch(url, { ...opt, signal: AbortSignal.timeout(ms) }); t = await r.text(); } catch { throw Object.assign(new Error('Le service ne répond pas'), { uncertain: final }); }
  let j = {}; try { j = t ? JSON.parse(t) : {}; } catch { /* réponse non JSON */ }
  if (!r.ok) throw Object.assign(new Error(j.error?.error_user_msg || j.error?.message || j.error_description || j.detail || j.message || `Refus du service (${r.status})`), { uncertain: final && r.status >= 500, status: r.status }); return { j, headers: r.headers };
}
export const post = (url, body, token, final, ms) => call(url, { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8', authorization: `Bearer ${token}` }, body: JSON.stringify(body) }, final, ms);

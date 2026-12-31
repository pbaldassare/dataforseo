const RETI = new Map([
  ["facebook.com", "Facebook"], ["fb.com", "Facebook"], ["instagram.com", "Instagram"],
  ["linkedin.com", "LinkedIn"], ["youtube.com", "YouTube"], ["tiktok.com", "TikTok"],
  ["x.com", "X"], ["twitter.com", "X"], ["linktr.ee", "Linktree"], ["pinterest.com", "Pinterest"],
  ["pinterest.it", "Pinterest"], ["threads.net", "Threads"], ["threads.com", "Threads"],
]);

/** I link originali restano nel database. Mostra solo destinazioni social riconosciute. */
export function linkSocial(profili: { url: string }[]) {
  const links = new Map<string, string>();
  for (const { url } of profili) {
    let u: URL;
    try { u = new URL(url); } catch { continue; }
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.port) continue;
    const nome = RETI.get(u.hostname.split(".").slice(-2).join("."));
    if (!nome || u.pathname === "/" || /^\/(?:l\.php|sharer|share|redirect)(?:\/|$)/i.test(u.pathname)) continue;
    u.protocol = "https:";
    if (nome === "LinkedIn") u.pathname = u.pathname.replace(/^(\/company\/[^/]+)\/admin\/.*/, "$1/");
    links.set(u.href, nome);
  }
  const visti = new Map<string, number>();
  return Array.from(links, ([url, rete]) => {
    const n = (visti.get(rete) ?? 0) + 1;
    visti.set(rete, n);
    return { url, nome: n === 1 ? rete : `${rete} ${n}` };
  });
}

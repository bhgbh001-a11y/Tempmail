"use client";
import { useEffect, useRef, useState } from "react";

async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, init), d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
}
type Prefs = { theme: string; labels: Record<string, string>; stars: string[] };
const folders = ["All", "Unread", "Starred", "With attachments"];

export default function Workspace() {
  const [accounts, setAccounts] = useState<any[]>([]), [domains, setDomains] = useState<string[]>([]);
  const [active, setActive] = useState(""), [name, setName] = useState(""), [domain, setDomain] = useState("");
  const [data, setData] = useState<{ key: string; items: any[] }>({ key: "", items: [] });
  const [open, setOpen] = useState<any>(null), [page, setPage] = useState(1), [nonce, setNonce] = useState(0);
  const [search, setSearch] = useState(""), [folder, setFolder] = useState("All"), [oldest, setOldest] = useState(false);
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>({ theme: "dark", labels: {}, stars: [] });
  const activeRef = useRef(""), searchRef = useRef<HTMLInputElement>(null);
  const run = (f: () => Promise<unknown>) => f().catch(e => setNote(e.message));
  const save = (p: Prefs) => { setPrefs(p); try { localStorage.setItem("duskmail", JSON.stringify(p)); } catch {} };
  const pick = (id: string) => { activeRef.current = id; setActive(id); setPage(1); setOpen(null); setSearch(""); };
  const current = accounts.find(a => a.id === active);
  const key = `${active}:${page}`, loaded = data.key === key, items = loaded ? data.items : [];

  useEffect(() => {
    try { const p = JSON.parse(localStorage.getItem("duskmail") ?? ""); setPrefs(x => ({ ...x, ...p })); } catch {}
    run(async () => {
      const d = await api("/api/accounts");
      setDomains(d.domains); setDomain(d.domains[0] ?? ""); setAccounts(d.accounts); pick(d.accounts[0]?.id ?? "");
    });
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); searchRef.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = prefs.theme; }, [prefs.theme]);

  // Polls only the active mailbox, never overlapping, and only while the tab is visible.
  useEffect(() => {
    if (!active) return;
    const c = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!document.hidden) try {
        const d = await api(`/api/mail?a=${active}&page=${page}`, { signal: c.signal });
        setData({ key: `${active}:${page}`, items: d["hydra:member"] ?? d.member ?? [] });
      } catch (e: any) { if (!c.signal.aborted) setNote(e.message); }
      if (!c.signal.aborted) timer = setTimeout(tick, 10000);
    };
    tick();
    return () => { c.abort(); clearTimeout(timer); };
  }, [active, page, nonce]);

  const create = () => run(async () => {
    setBusy(true);
    try {
      const a = await api("/api/accounts", { method: "POST", body: JSON.stringify({ username: name, domain }) });
      setAccounts(x => [...x, a]); pick(a.id); setName(""); setNote("Address created.");
    } finally { setBusy(false); }
  });
  const removeAccount = () => confirm("Permanently delete this address?") && run(async () => {
    await api("/api/accounts?a=" + active, { method: "DELETE" });
    const rest = accounts.filter(a => a.id !== active);
    setAccounts(rest); pick(rest[0]?.id ?? ""); setNote("Address deleted.");
  });
  const read = (id: string) => run(async () => {
    const m = await api(`/api/mail?a=${active}&m=${id}`);
    if (activeRef.current !== active) return;
    setOpen(m);
    setData(d => ({ ...d, items: d.items.map(x => x.id === id ? { ...x, seen: true } : x) }));
  });
  const copy = (text: string) => run(async () => { await navigator.clipboard.writeText(text); setNote("Copied."); });

  const shown = items.filter(m =>
    (folder === "All" || (folder === "Unread" && !m.seen) || (folder === "Starred" && prefs.stars.includes(m.id)) || (folder === "With attachments" && m.hasAttachments)) &&
    `${m.subject} ${m.from?.name} ${m.from?.address} ${m.intro}`.toLowerCase().includes(search.toLowerCase()));
  if (oldest) shown.reverse();
  const link = open ? `/api/mail?a=${active}&m=${open.id}` : "";

  return <main className={"shell" + (open ? " reading" : "")}>
    <aside className="pane side space-y-3">
      <div className="flex justify-between items-center"><b className="text-lg">Duskmail</b>
        <button onClick={() => save({ ...prefs, theme: prefs.theme === "dark" ? "light" : "dark" })}>{prefs.theme === "dark" ? "Light" : "Dark"}</button></div>
      <input className="w-full" aria-label="Username" placeholder="Username (optional)" value={name} onChange={e => setName(e.target.value)} />
      <select className="w-full" aria-label="Domain" value={domain} onChange={e => setDomain(e.target.value)}>{domains.map(d => <option key={d}>{d}</option>)}</select>
      <button className="primary w-full" disabled={!domain || busy} onClick={create}>{busy ? "Creating…" : "Generate email"}</button>
      <nav aria-label="Addresses">{accounts.map(a =>
        <button key={a.id} className={"item break-all" + (a.id === active ? " on" : "")} onClick={() => pick(a.id)}>{prefs.labels[a.id] || a.address}</button>)}</nav>
      {current && <>
        <p className="mut break-all">{current.address}</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => copy(current.address)}>Copy</button>
          <button onClick={() => { const v = prompt("Local name for this address", prefs.labels[active] ?? ""); if (v !== null) save({ ...prefs, labels: { ...prefs.labels, [active]: v } }); }}>Rename</button>
          <button onClick={removeAccount}>Delete</button></div></>}
      <nav aria-label="Filters">{folders.map(f => <button key={f} className={"item" + (f === folder ? " on" : "")} onClick={() => setFolder(f)}>{f}</button>)}</nav>
      <p className="mut">Not for banking, sensitive messages or account recovery. Email by <a className="underline" href="https://mail.tm">Mail.tm</a>.</p>
    </aside>

    <section className="pane list">
      <input ref={searchRef} className="w-full" aria-label="Search messages" placeholder="Search this page (Ctrl+K)" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="flex gap-2 mt-2"><button onClick={() => setOldest(!oldest)}>{oldest ? "Oldest first" : "Newest first"}</button>
        <button disabled={!active} onClick={() => setNonce(n => n + 1)}>Refresh</button></div>
      {!active ? <p className="mut mt-4">Generate an address to start receiving mail.</p>
        : !loaded ? <p className="mut mt-4 animate-pulse">Loading inbox…</p>
        : !shown.length ? <p className="mut mt-4">No messages match here.</p>
        : shown.map(m => <button key={m.id} className={"item" + (open?.id === m.id ? " on" : "")} onClick={() => read(m.id)}>
            <span className="avatar">{(m.from?.name || m.from?.address || "?")[0].toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{!m.seen && "● "}{m.from?.name || m.from?.address}</span>
              <b className="block truncate">{prefs.stars.includes(m.id) && "★ "}{m.subject || "(no subject)"}</b>
              <span className="block truncate mut">{m.intro}</span>
              <span className="block mut">{new Date(m.createdAt).toLocaleString()}{m.hasAttachments && ", has attachment"}</span>
            </span></button>)}
      <div className="flex gap-2 mt-3"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button>
        <button disabled={items.length < 30} onClick={() => setPage(page + 1)}>Older</button></div>
    </section>

    <article className="pane reader space-y-3">
      {!open ? <p className="mut">Select a message to read it.</p> : <>
        <button className="back" onClick={() => setOpen(null)}>Back to inbox</button>
        <h1 className="text-xl font-semibold">{open.subject || "(no subject)"}</h1>
        <p className="mut break-all">From {open.from?.address}<br />To {open.to?.map((t: any) => t.address).join(", ")}<br />{new Date(open.createdAt).toLocaleString()}</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => save({ ...prefs, stars: prefs.stars.includes(open.id) ? prefs.stars.filter(s => s !== open.id) : [...prefs.stars, open.id] })}>{prefs.stars.includes(open.id) ? "Unstar" : "Star"}</button>
          <button onClick={() => copy(open.text ?? "")}>Copy text</button>
          <a className="underline self-center" href={link + "&source=1"}>Download source</a>
          <button onClick={() => confirm("Delete this message?") && run(async () => { await api(link, { method: "DELETE" }); setOpen(null); setNonce(n => n + 1); setNote("Message deleted."); })}>Delete</button></div>
        {open.html?.length
          ? <iframe title="Email content" sandbox="allow-popups allow-popups-to-escape-sandbox" className="w-full h-[60vh] bg-white rounded-lg"
              srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><base target="_blank">` + open.html.join("")} />
          : <pre className="whitespace-pre-wrap">{open.text}</pre>}
        {open.attachments?.map((f: any) => <a key={f.id} className="block underline" href={`${link}&att=${f.id}`} download={f.filename}>{f.filename}</a>)}
      </>}
    </article>
    {note && <button role="status" className="fixed bottom-4 right-4 z-10 primary" onClick={() => setNote("")}>{note} ✕</button>}
  </main>;
}

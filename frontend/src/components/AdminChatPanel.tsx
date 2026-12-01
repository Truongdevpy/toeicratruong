import React, { useEffect, useRef, useState } from 'react';
import { Search, Send, Trash2, MessageSquare, ChevronLeft, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Pagination } from './common/Pagination';
import { chatService } from '../services/chatService';

export function AdminChatPanel() {
  const { user } = useAuth();
  const [chatTab, setChatTab] = useState<'community' | 'private'>('community');
  const [search, setSearch] = useState(''), [page, setPage] = useState(1), [messagePage, setMessagePage] = useState(1);
  const [conversations, setConversations] = useState<any>({ items: [], total: 0 }), [thread, setThread] = useState<any>({ items: [], total: 0 });
  const [selected, setSelected] = useState<any>(null), [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false), [sending, setSending] = useState(false), [deleting, setDeleting] = useState<number | null>(null), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [replyTo, setReplyTo] = useState<any>(null);
  const [reacting, setReacting] = useState<number | null>(null);
  const react = async (id: number, emoji: string | null) => {
    setReacting(id); setError('');
    try { await api.reactCommunityMessage(id, emoji); setReload(value => value + 1); }
    catch { setError('Không lưu được cảm xúc. Vui lòng thử lại.'); }
    finally { setReacting(null); }
  };
  useEffect(() => {
    const refresh = () => setReload(value => value + 1);
    const stopCommunity = chatService.onCommunityMessage(refresh);
    const stopPrivate = chatService.onNewMessage(refresh);
    return () => { stopCommunity(); stopPrivate(); };
  }, []);
  const select = (item: any) => { setSelected(item); setMessagePage(1); setThread({ items: [], total: 0 }); setError(''); };
  useEffect(() => {
    let alive = true;
    api.getAdminConversations(page, search).then(data => { if (alive) setConversations(data); }).catch(() => { if (alive) setError('Không tải được hội thoại. Vui lòng thử lại.'); });
    return () => { alive = false; };
  }, [page, search, reload]);
  useEffect(() => {
    if (chatTab === 'private' && !selected) return;
    let alive = true;
    setLoading(true); setError('');
    const request = chatTab === 'community' ? api.getAdminCommunityChat(messagePage) : api.getAdminThread(selected.first_id, selected.second_id, messagePage);
    request.then(data => { if (alive) setThread(data); }).catch(() => { if (alive) setError('Không tải được tin nhắn. Vui lòng thử lại.'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [chatTab, selected, messagePage, reload]);
  useEffect(() => { if (messagePage === 1) end.current?.scrollIntoView?.({ block: 'nearest' }); }, [thread, messagePage]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') setReload(value => value + 1); }, 10000);
    return () => window.clearInterval(timer);
  }, []);
  const own = chatTab === 'community' || selected && (selected.first_id === user?.id || selected.second_id === user?.id);
  const peer = selected ? (selected.first_id === user?.id ? selected.second_id : selected.first_id) : null;
  const peerName = selected ? (selected.first_id === user?.id ? selected.second_name : selected.first_name) : '';
  const draftKey = chatTab === 'community' ? 'community' : selected?.id ?? '';
  const text = drafts[draftKey] ?? '';
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!own || (chatTab === 'private' && (!selected || !peer)) || !text.trim() || sending) return;
    setSending(true); setError('');
    try { if (chatTab === 'community') { if (replyTo) await api.sendAdminCommunityChat(text, replyTo.id); else await api.sendAdminCommunityChat(text); setReplyTo(null); } else await api.replyAdminMessage(peer, text); setDrafts(previous => ({ ...previous, [draftKey]: '' })); setMessagePage(1); setReload(value => value + 1); }
    catch { setError('Không gửi được tin nhắn. Nội dung của bạn vẫn được giữ lại.'); }
    finally { setSending(false); }
  };
  const remove = async (id: number) => {
    if (!window.confirm('Xóa nội dung tin nhắn này với tất cả người dùng? Không thể khôi phục nội dung.')) return;
    setDeleting(id); setError('');
    try { if (chatTab === 'community') await api.deleteAdminCommunityChat(id); else await api.deleteAdminMessage(id); setReload(value => value + 1); }
    catch { setError('Không xóa được tin nhắn. Vui lòng thử lại.'); }
    finally { setDeleting(null); }
  };
  return <div className="min-w-0 space-y-3"><div role="tablist" aria-label="Loại tin nhắn" className="flex gap-2 rounded-lg border bg-white p-2">{([['community', 'Cộng đồng'], ['private', 'Tin nhắn riêng']] as const).map(([tab, label]) => <button key={tab} role="tab" aria-selected={chatTab === tab} onClick={() => { setChatTab(tab); setMessagePage(1); setThread({ items: [], total: 0 }); setError(''); }} className={`min-h-11 rounded-lg px-5 text-sm font-bold ${chatTab === tab ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>)}</div><section aria-label="Tin nhắn quản trị" className="flex h-[calc(100dvh-14rem)] min-h-96 min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
    <aside className={`${chatTab === 'community' ? 'hidden' : selected ? 'hidden md:flex' : 'flex'} w-full min-w-0 shrink-0 flex-col border-r border-slate-200 md:w-72 xl:w-80`}>
      <div className="space-y-3 border-b p-4"><div className="flex items-center justify-between"><h2 className="font-bold">Đoạn chat</h2><button aria-label="Làm mới hội thoại" onClick={() => setReload(value => value + 1)} className="min-h-11 min-w-11 rounded-xl hover:bg-slate-100"><RefreshCw className="mx-auto h-4 w-4" /></button></div><label className="flex items-center gap-2 rounded-xl bg-slate-100 px-3"><Search className="h-4 w-4 text-slate-400" /><input aria-label="Tìm hội thoại" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Tìm người trò chuyện" className="min-h-11 w-full min-w-0 bg-transparent text-sm outline-none" /></label></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">{conversations.items.map((item: any) => {
        const mine = item.first_id === user?.id || item.second_id === user?.id;
        const name = mine ? (item.first_id === user?.id ? item.second_name : item.first_name) : `${item.first_name} ↔ ${item.second_name}`;
        return <button key={item.id} aria-current={selected?.id === item.id ? 'true' : undefined} onClick={() => select(item)} className={`mb-1 flex w-full items-center gap-3 rounded-lg p-3 text-left ${selected?.id === item.id ? 'bg-blue-50' : 'hover:bg-slate-50'}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">{name.slice(0, 2).toUpperCase()}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{name}</strong><span className="block truncate text-xs text-slate-500">{item.last_message}</span></span></button>;
      })}{conversations.items.length === 0 && <p className="p-4 text-sm text-slate-500">Chưa có hội thoại phù hợp.</p>}</div>
      <div className="p-3"><Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(conversations.total / 12))} totalItems={conversations.total} pageSize={12} onPageChange={setPage} itemLabel="hội thoại" /></div>
    </aside>
    <div className={`${chatTab === 'community' || selected ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
      {chatTab === 'private' && !selected ? <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center text-slate-500"><MessageSquare className="h-12 w-12 text-blue-400" /><h3 className="font-bold text-slate-800">Tin nhắn của bạn</h3><p className="text-sm">Chọn một hội thoại để đọc và trả lời.</p></div> : <>
        <header className="flex shrink-0 items-center gap-3 border-b p-4"><button style={{ display: chatTab === 'community' ? 'none' : undefined }} aria-label="Trở về danh sách hội thoại" onClick={() => setSelected(null)} className="min-h-11 min-w-11 rounded-xl hover:bg-slate-100 md:hidden"><ChevronLeft className="mx-auto h-5 w-5" /></button><div className="min-w-0"><h3 className="truncate font-bold">{chatTab === 'community' ? 'Trò chuyện cộng đồng' : own ? peerName : `${selected.first_name} ↔ ${selected.second_name}`}</h3><p className="text-xs text-slate-500">{chatTab === 'community' ? 'Mọi người cùng trò chuyện tại đây' : own ? 'Trò chuyện riêng' : 'Đang xem hội thoại với quyền quản trị'}</p></div></header>
        {error && <p role="alert" className="bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div role="log" aria-label="Nội dung hội thoại" className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4 sm:p-6">
          {loading && (
            <div data-testid="admin-chat-skeleton" aria-busy="true" className="space-y-3 py-2 animate-pulse">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
                  <div className="h-12 w-56 rounded-xl bg-stone-200/80 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          )}
          {thread.total > 30 && <Pagination currentPage={messagePage} totalPages={Math.ceil(thread.total / 30)} totalItems={thread.total} pageSize={30} onPageChange={setMessagePage} itemLabel="tin nhắn" />}
          {thread.items.map((item: any) => { const mine = item.sender_id === user?.id; const removed = item.content === '[Tin nhắn đã bị quản trị viên xóa]'; return <div key={item.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}><div className="max-w-[88%] space-y-1 sm:max-w-[75%]"><p className={`text-xs text-slate-500 ${mine ? 'text-right' : ''}`}>{mine ? 'Bạn' : item.sender_name}</p><div className={`whitespace-pre-wrap break-words rounded-xl px-4 py-3 text-sm ${mine ? 'rounded-br-sm bg-[#1E3A8A] text-white' : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'} ${removed ? 'italic opacity-70' : ''}`}>{chatTab === 'community' && item.reply_to && <blockquote className="mb-2 border-l-2 border-blue-300 pl-3 text-xs opacity-80"><strong>{item.reply_to.sender_name}</strong><p>{item.reply_to.content}</p></blockquote>}{item.content}</div>{chatTab === 'community' && !removed && <div className="flex flex-wrap items-center gap-1"><button aria-label={`Tr\u1ea3 l\u1eddi tin nh\u1eafn ${item.id}`} onClick={() => { setReplyTo(item); composer.current?.focus(); }} className="min-h-11 rounded-lg px-2 text-xs text-blue-700">{'Tr\u1ea3 l\u1eddi'}</button>{['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F44F}'].map(emoji => { const reaction = item.reactions?.find((entry: any) => entry.emoji === emoji); return <button key={emoji} aria-label={`C\u1ea3m x\u00fac ${emoji} tin nh\u1eafn ${item.id}`} aria-pressed={!!reaction?.mine} disabled={reacting !== null} onClick={() => void react(item.id, reaction?.mine ? null : emoji)} className={`min-h-11 min-w-11 rounded-lg px-2 text-sm ${reaction?.mine ? 'bg-blue-100 ring-1 ring-blue-400' : 'hover:bg-slate-200'}`}>{emoji}{reaction?.count ? ` ${reaction.count}` : ''}</button>; })}</div>}<div className="flex items-center justify-between gap-2"><time className="text-[10px] text-slate-400">{new Date(item.created_at).toLocaleString('vi-VN')}</time>{!removed && <button aria-label={`Xóa tin nhắn ${item.id}`} title="Xóa tin nhắn" disabled={deleting !== null} onClick={() => void remove(item.id)} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>}</div></div></div>; })}<div ref={end} />
        </div>
        {own ? <div className="shrink-0">{chatTab === 'community' && replyTo && <div className="flex items-center gap-2 border-t bg-blue-50 px-4 py-2 text-sm"><div className="min-w-0 flex-1"><strong>{'Tr\u1ea3 l\u1eddi '}{replyTo.sender_name}</strong><p className="truncate">{replyTo.content}</p></div><button type="button" aria-label={'H\u1ee7y tr\u1ea3 l\u1eddi'} disabled={sending} onClick={() => setReplyTo(null)} className="min-h-11 min-w-11">{'\u00d7'}</button></div>}<form onSubmit={send} className="flex shrink-0 items-end gap-3 border-t bg-white p-3 sm:p-4"><textarea ref={composer} aria-label="Nhập tin nhắn" rows={2} maxLength={4000} value={text} onChange={e => setDrafts(previous => ({ ...previous, [draftKey]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(e); } }} placeholder="Nhập tin nhắn…" className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500" /><button aria-label="Gửi tin nhắn" disabled={sending || !text.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A] text-white disabled:opacity-40"><Send className="h-5 w-5" /></button></form></div> : <div className="flex shrink-0 flex-wrap gap-2 border-t p-3"><p className="w-full text-xs text-slate-500">Để trả lời, mở đoạn chat riêng bằng tài khoản của bạn:</p>{[[selected.first_id, selected.first_name], [selected.second_id, selected.second_name]].map(([id, name]) => <button key={id} onClick={() => select({ id: `own-${id}`, first_id: user?.id, first_name: user?.full_name, second_id: id, second_name: name })} className="min-h-11 rounded-xl bg-blue-50 px-3 text-sm font-semibold text-blue-700">Nhắn với {name}</button>)}</div>}
      </>}
      {chatTab === 'private' && !selected && error && <p role="alert" className="p-3 text-sm text-red-700">{error}</p>}
    </div>
  </section></div>;
}

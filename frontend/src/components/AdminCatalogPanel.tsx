import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, ShieldOff } from 'lucide-react';
import { api } from '../services/api';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import { cleanDisplayName } from '../utils/displayName';
import { Pagination } from './common/Pagination';
import { CustomAudioPlayer } from './common/CustomAudioPlayer';

export function AdminCatalogPanel({ module }: { module: 'media' | 'leaderboard' }) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(12);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(module === 'media' ? 'all' : 'exp');
  const [sort, setSort] = useState('newest');
  const [excludeAdmins, setExcludeAdmins] = useState(true);
  const [reload, setReload] = useState(0);
  const cacheKey = `admin:catalog:${module}:${page}:${size}:${search}:${filter}:${sort}:${excludeAdmins}`;
  const [result, setResult] = useState<any>(() => getSwrCache<any>(cacheKey) || { items: [], total: 0 });
  const [loading, setLoading] = useState(() => !getSwrCache<any>(cacheKey));
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const cached = getSwrCache<any>(cacheKey);
    if (cached) {
      setResult(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');
    const request =
      module === 'media'
        ? api.getAdminMediaFiles(page, size, search, filter, sort)
        : api.getAdminRankings(page, size, search, filter, excludeAdmins);
    request
      .then((data) => {
        if (alive) {
          setResult(data);
          setSwrCache(cacheKey, data);
        }
      })
      .catch(() => {
        if (alive) setError('Không tải được dữ liệu. Vui lòng thử lại.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [module, page, size, search, filter, sort, excludeAdmins, reload]);

  const control =
    'min-h-11 rounded-xl border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-800 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]';

  return (
    <section className="min-w-0 space-y-5 rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 transition-colors">
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {module === 'media' ? 'Thư viện đa phương tiện' : 'Bảng xếp hạng học viên'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {module === 'media'
            ? 'Ảnh, âm thanh và video trong các thư mục đang được website phục vụ. Danh mục tự cập nhật sau tối đa 60 giây.'
            : 'Dữ liệu hồ sơ xếp hạng hiện có của học viên đang hoạt động. Điểm và XP hiển thị theo lần đồng bộ gần nhất.'}
        </p>
      </div>

      {/* Quick filter tabs for Media Library */}
      {module === 'media' && (
        <div data-testid="media-quick-filter-tabs" role="tablist" aria-label="Lọc nhanh loại tệp" className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'Tất cả' },
            { id: 'image', label: 'Hình ảnh' },
            { id: 'audio', label: 'Âm thanh' },
            { id: 'video', label: 'Video' },
          ].map((tab) => {
            const selected = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setFilter(tab.id);
                  setPage(1);
                }}
                className={`min-h-9 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer border ${
                  selected
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] dark:bg-indigo-600 dark:border-indigo-600'
                    : 'bg-[#FAF9F6] dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-[#E7E5E4] dark:border-slate-700 hover:bg-[#EEF2FF] dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Responsive 2-row toolbar on < 640px so search input never squeezes */}
      <div data-testid="catalog-toolbar" className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
        <input
          type="search"
          aria-label="Tìm kiếm danh mục"
          placeholder={module === 'media' ? 'Tìm theo đường dẫn hoặc tên file' : 'Tìm theo tên hoặc ID học viên'}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className={control + ' w-full sm:flex-1 sm:min-w-[220px]'}
        />
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 sm:gap-3">
          {module === 'leaderboard' && (
            <select
              aria-label="Tiêu chí xếp hạng"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
              className={control + ' w-full sm:w-auto'}
            >
              <option value="exp">Kinh nghiệm (XP)</option>
              <option value="score">Điểm TOEIC</option>
              <option value="streak">Chuỗi ngày học</option>
              <option value="practice">Số câu đã làm</option>
            </select>
          )}
          {module === 'media' && (
            <select
              aria-label="Sắp xếp tệp"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className={control + ' w-full sm:w-auto'}
            >
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
            </select>
          )}
          {module === 'leaderboard' && (
            <label className="col-span-2 sm:col-span-1 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E7E5E4] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={excludeAdmins}
                onChange={(e) => {
                  setExcludeAdmins(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded accent-[#1E3A8A] cursor-pointer"
              />
              <ShieldOff className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-indigo-400 shrink-0" />
              <span>Ẩn tài khoản Quản trị viên</span>
            </label>
          )}
          <button
            type="button"
            onClick={() => setReload((value) => value + 1)}
            className={control + ' w-full sm:w-auto inline-flex items-center justify-center gap-1.5 font-semibold hover:bg-[#FAF9F6] dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap'}
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      <div aria-live="polite">
        {loading && (
          <div data-testid="admin-catalog-skeleton" aria-busy="true" className="animate-pulse">
            {module === 'media' ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-3">
                    <div className="aspect-video w-full rounded-lg bg-stone-200 dark:bg-slate-700" />
                    <div className="h-4 w-3/4 rounded bg-stone-200 dark:bg-slate-700" />
                    <div className="h-3.5 w-1/2 rounded bg-stone-100 dark:bg-slate-700/70" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                ))}
              </div>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-400">{error}</p>}
      </div>

      {!loading && !error && (
        <>
          {result.items.length === 0 ? (
            <p role="status" className="rounded-xl bg-[#FAF9F6] dark:bg-slate-800/70 border border-[#E7E5E4] dark:border-slate-800 p-6 text-sm text-slate-600 dark:text-slate-300">
              Không có dữ liệu phù hợp.
            </p>
          ) : module === 'media' ? (
            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {result.items.map((item: any) => (
                <MediaCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <>
              {/* Mobile Card List (< 768px) */}
              <div data-testid="admin-leaderboard-mobile-list" className="block md:hidden space-y-3">
                {result.items.map((item: any) => (
                  <article key={item.id} className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-[#EEF2FF] dark:bg-indigo-950/60 text-[#1E3A8A] dark:text-indigo-200 font-bold text-xs tabular-nums whitespace-nowrap">
                            #{item.rank}
                          </span>
                          <strong className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {cleanDisplayName(item.full_name) || item.full_name}
                          </strong>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">ID: {item.id}</p>
                      </div>
                      <span className="text-sm font-extrabold text-[#1E3A8A] dark:text-indigo-300 tabular-nums whitespace-nowrap">
                        {item.current_score ?? 0} điểm
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#E7E5E4] dark:border-slate-700/70">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">XP: </span>
                        <strong className="text-slate-900 dark:text-slate-100 tabular-nums">{item.exp_points ?? 0}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Chuỗi ngày: </span>
                        <strong className="text-slate-900 dark:text-slate-100 tabular-nums">{item.streak_days ?? 0}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Số câu: </span>
                        <strong className="text-slate-900 dark:text-slate-100 tabular-nums">{item.questions_count ?? 0}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Chính xác: </span>
                        <strong className="text-slate-900 dark:text-slate-100 tabular-nums">{item.accuracy_pct ?? 0}%</strong>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Cập nhật: {item.updated_at ? new Date(item.updated_at).toLocaleString('vi-VN') : '—'}
                    </div>
                  </article>
                ))}
              </div>

              {/* Tablet & Desktop Table (>= 768px) */}
              <div className="hidden md:block w-full overflow-x-auto pb-2">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead>
                    <tr className="bg-[#FAF9F6] dark:bg-slate-800/70 text-slate-700 dark:text-slate-200">
                      {['Hạng trong kết quả', 'Học viên', 'Điểm TOEIC', 'XP', 'Chuỗi ngày', 'Số câu', 'Độ chính xác', 'XP từ vựng', 'XP ngữ pháp', 'Cập nhật'].map((label, idx, arr) => (
                        <th className={`whitespace-nowrap border-b border-[#E7E5E4] dark:border-slate-800 p-3 font-bold ${idx === arr.length - 1 ? 'pr-6' : ''}`} key={label}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4] dark:divide-slate-800">
                    {result.items.map((item: any) => (
                      <tr key={item.id} className="hover:bg-[#FAF9F6]/70 dark:hover:bg-slate-800/40">
                        <td className="whitespace-nowrap p-3 tabular-nums font-semibold text-slate-900 dark:text-white">{item.rank}</td>
                        <td className="whitespace-nowrap p-3">
                          <strong className="text-slate-900 dark:text-white">{cleanDisplayName(item.full_name) || item.full_name}</strong>
                          <p className="text-xs text-slate-500 dark:text-slate-400">ID: {item.id}</p>
                        </td>
                        {[
                          item.current_score,
                          item.exp_points,
                          item.streak_days,
                          item.questions_count,
                          `${item.accuracy_pct ?? 0}%`,
                          item.vocab_exp,
                          item.grammar_exp,
                          item.updated_at ? new Date(item.updated_at).toLocaleString('vi-VN') : '—',
                        ].map((value, index, arr) => (
                          <td className={`whitespace-nowrap p-3 tabular-nums text-slate-700 dark:text-slate-300 ${index === arr.length - 1 ? 'pr-6' : ''}`} key={index}>
                            {value ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <Pagination
            currentPage={page}
            totalPages={Math.max(1, Math.ceil(result.total / size))}
            totalItems={result.total}
            pageSize={size}
            onPageChange={setPage}
            pageSizeOptions={[6, 12, 30, 60]}
            onPageSizeChange={(value) => {
              if (typeof value === 'number') {
                setSize(value);
                setPage(1);
              }
            }}
            itemLabel={module === 'media' ? 'tệp' : 'học viên'}
          />
        </>
      )}
    </section>
  );
}

function MediaCard({ item }: { item: any }) {
  const [broken, setBroken] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(item.url).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }).catch(() => {});
    }
  };

  const fileName = item.path.split('/').pop() || item.path;
  const displayName = fileName.length > 38 ? `${fileName.slice(0, 20)}…${fileName.slice(-14)}` : fileName;

  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 flex flex-col justify-between">
      <div className="space-y-3">
        {broken ? (
          <div className="aspect-video flex items-center justify-center rounded-lg bg-stone-100 dark:bg-slate-800 p-3">
            <p role="status" className="text-sm text-rose-700 dark:text-rose-400">Không tải được tệp xem trước.</p>
          </div>
        ) : item.type === 'image' ? (
          <div className="aspect-video flex items-center justify-center overflow-hidden rounded-lg bg-stone-100 dark:bg-slate-800">
            <img
              src={item.url}
              alt={fileName}
              loading="lazy"
              onError={() => setBroken(true)}
              className="aspect-video w-full bg-stone-100 dark:bg-slate-800 object-contain rounded-lg"
            />
          </div>
        ) : item.type === 'video' ? (
          <div className="aspect-video flex items-center justify-center overflow-hidden rounded-lg bg-stone-100 dark:bg-slate-800">
            <video src={item.url} controls preload="none" onError={() => setBroken(true)} className="h-full w-full rounded-lg object-contain" />
          </div>
        ) : (
          <CustomAudioPlayer
            src={item.url}
            compact
            title={fileName}
            enableKeyboardShortcuts={false}
            onError={() => setBroken(true)}
          />
        )}
        <div className="space-y-1">
          <p title={item.path} className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{displayName}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {item.content_type} · {(item.size / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KB
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E7E5E4] dark:border-slate-800">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] dark:text-indigo-300 hover:underline whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Mở tệp gốc</span>
        </a>
        <button
          type="button"
          onClick={handleCopyUrl}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Đã sao chép' : 'Sao chép URL'}</span>
        </button>
      </div>
    </article>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { eventsAPI } from '../api/events';
import Pagination from '../components/ui/Pagination';
import Spinner from '../components/ui/Spinner';
import { inputClass } from '../components/ui/styles';
import { getId } from '../lib/event';

function ResultStatusBadge({ status }) {
  const normalized = String(status ?? '').toLowerCase();

  if (normalized === 'finished' || normalized === 'ok') {
    return (
      <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wide">
        {status}
      </span>
    );
  }

  if (normalized === 'dnf' || normalized === 'dsq') {
    return (
      <span className="bg-[#fde9de] text-[#b45309] text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wide">
        {status}
      </span>
    );
  }

  return (
    <span className="bg-gray-100 text-gray-600 text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wide">
      {status || '-'}
    </span>
  );
}

export default function Results() {
  const { id } = useParams();
  const [eventName, setEventName] = useState('');
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    eventsAPI
      .get(id)
      .then((res) => {
        setEventName(res.data.event.name);
        setCategories(res.data.categories);
      })
      .catch((err) => setError(getErrorMessage(err, 'Event not found.')));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    eventsAPI
      .results(id, { page, limit: 50, category_id: categoryId || undefined })
      .then((res) => {
        if (cancelled) return;
        setRows(res.data);
        setMeta(res.meta);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, page, categoryId]);

  const totalResults = meta?.total ?? rows.length;

  return (
    <div className="mx-auto max-w-5xl pb-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Official Standings
          </p>
          <h2 className="text-3xl font-bold text-gray-900">Race results</h2>
          <p className="text-sm text-gray-500 mt-1">
            {eventName || 'Final race timings, rankings, and runner statuses.'}
          </p>
        </div>
        <span className="bg-white px-4 py-2 rounded-full shadow-sm text-sm font-semibold flex items-center gap-2 border border-gray-200 self-start sm:self-auto">
          <span className="w-2 h-2 bg-green-500 rounded-full" /> Nusantara Trail Series
        </span>
      </div>

      {/* Filter & Navigation Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="w-full sm:max-w-xs">
            <label
              htmlFor="results-category"
              className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400"
            >
              Filter by category
            </label>
            <select
              id="results-category"
              aria-label="Filter by category"
              className={inputClass}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={getId(c)} value={getId(c)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-end">
            <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide">
              {totalResults} Results
            </span>
            <Link
              to={`/dashboard/events/${id}`}
              className="rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 px-3.5 py-2 text-xs font-bold text-gray-700 transition"
            >
              ← Back to event
            </Link>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Table Card */}
      {loading ? (
        <div className="py-10">
          <Spinner />
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100 flex items-center justify-between">
            <h3 className="font-bold text-lg text-gray-900">Leaderboard</h3>
            <span className="text-xs text-gray-400">
              Page {meta?.page ?? 1} of {meta?.last_page ?? 1}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50/80 border-b border-gray-100 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                <tr>
                  <th className="px-6 py-3.5">Rank</th>
                  <th className="px-6 py-3.5">Cat. rank</th>
                  <th className="px-6 py-3.5">BIB</th>
                  <th className="px-6 py-3.5">Name</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Finish time</th>
                  <th className="px-6 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/60 transition">
                    <td className="px-6 py-3.5 font-bold text-gray-900">
                      {r.overallRank ?? '-'}
                    </td>
                    <td className="px-6 py-3.5 font-semibold text-[#183626]">
                      {r.categoryRank ?? '-'}
                    </td>
                    <td className="px-6 py-3.5 font-mono font-semibold text-gray-700">
                      {r.bibNumber ?? '-'}
                    </td>
                    <td className="px-6 py-3.5 font-semibold text-gray-900">
                      {r.bibName || '-'}
                    </td>
                    <td className="px-6 py-3.5 text-gray-600">{r.category || '-'}</td>
                    <td className="px-6 py-3.5 font-mono font-semibold text-gray-900">
                      {r.finishTime ?? '-'}
                    </td>
                    <td className="px-6 py-3.5">
                      <ResultStatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-sm text-gray-500">
                      Results have not been published yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Pagination page={meta?.page ?? 1} lastPage={meta?.last_page} onChange={setPage} />
    </div>
  );
}
import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dataService } from '../services/dataService';
import {
  EXPENSE_CATEGORY_LIST,
  type Expense,
  type ExpenseCategory,
} from '../types/database';
import { formatDateIST, formatINR, getISTDateInputValue } from '../utils/formatters';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateViews';

export function ExpensesPage() {
  const { isDemoMode } = useAuth();
  const { showToast } = useToast();
  const { business, expenses, isLoading, error, reloadWorkspace } = useWorkspace();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ExpenseCategory>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [expenseDate, setExpenseDate] = useState(getISTDateInputValue());
  const [category, setCategory] = useState<ExpenseCategory>('Shipping');
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (dateFrom && e.expense_date < dateFrom) return false;
      if (dateTo && e.expense_date > dateTo) return false;
      if (q) {
        const hay = `${e.description} ${e.receipt_reference} ${e.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, search, categoryFilter, dateFrom, dateTo]);

  const totalFiltered = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const openCreate = () => {
    setEditing(null);
    setExpenseDate(getISTDateInputValue());
    setCategory('Shipping');
    setAmount(0);
    setDescription('');
    setReceiptRef('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setExpenseDate(exp.expense_date);
    setCategory(exp.category);
    setAmount(exp.amount);
    setDescription(exp.description);
    setReceiptRef(exp.receipt_reference);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (amount <= 0) {
      setFormError('Expense amount must be greater than zero.');
      return;
    }
    if (!description.trim()) {
      setFormError('Description is required.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await dataService.updateExpense(
          editing.id,
          {
            expense_date: expenseDate,
            category,
            amount,
            description: description.trim(),
            receipt_reference: receiptRef.trim(),
          },
          isDemoMode
        );
        showToast('Expense updated', 'success');
      } else {
        await dataService.createExpense(
          business.id,
          {
            expense_date: expenseDate,
            category,
            amount,
            description: description.trim(),
            receipt_reference: receiptRef.trim(),
          },
          isDemoMode
        );
        showToast('Expense recorded', 'success');
      }
      await reloadWorkspace();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await dataService.deleteExpense(deleteTarget.id, isDemoMode);
      await reloadWorkspace();
      showToast('Expense deleted', 'success');
      setDeleteTarget(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reloadWorkspace} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800/80 bg-[#12141A] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Business Expenses</h2>
            <p className="text-xs text-zinc-400">
              Filtered total:{' '}
              <span className="font-semibold text-[#E5C76B]">{formatINR(totalFiltered, true)}</span>{' '}
              across {filteredExpenses.length} entries (included in Net Profit reports)
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
          >
            <Plus className="h-4 w-4" /> Add Expense
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description or receipt reference..."
              className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] py-2 pr-3 pl-9 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ExpenseCategory)}
            className="rounded-xl border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {EXPENSE_CATEGORY_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-2 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-[#0B0C0F] px-2 py-2 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {filteredExpenses.length === 0 ? (
        <EmptyState
          title="No expenses recorded"
          description="Track shipping, packaging, ads, purchases, and operations expenses here."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B]"
            >
              Add First Expense
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#12141A]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#161922] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-4 py-3 font-medium">Receipt Ref</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3.5 text-zinc-300">{formatDateIST(exp.expense_date)}</td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-full border border-zinc-700 bg-zinc-800/70 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200">
                        {exp.category}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-white">{exp.description}</td>
                    <td className="px-4 py-3.5 text-zinc-400">{exp.receipt_reference || '—'}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-rose-300">
                      {formatINR(exp.amount, true)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Expense' : 'Record Expense'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Date *</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              >
                {EXPENSE_CATEGORY_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">Amount (INR) *</label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">Description *</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Velvet packaging boxes & bubble mailers"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Receipt / Invoice Reference (optional)
            </label>
            <input
              type="text"
              value={receiptRef}
              onChange={(e) => setReceiptRef(e.target.value)}
              placeholder="e.g. DEL-INV-882"
              className="w-full rounded-lg border border-zinc-700 bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-black hover:bg-[#E5C76B] disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Expense' : 'Record Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense?"
        message={`Delete expense "${deleteTarget?.description}" (${formatINR(
          deleteTarget?.amount ?? 0,
          true
        )})? Net profit reports will recalculate immediately.`}
        confirmLabel="Delete Expense"
        isBusy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

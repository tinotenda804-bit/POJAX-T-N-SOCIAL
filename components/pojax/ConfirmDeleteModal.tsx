"use client";

import React from "react";

type ConfirmDeleteModalProps = {
  open: boolean;
  itemLabel?: string;
  onConfirmYes: () => void;
  onCancelNo: () => void;
};

export default function ConfirmDeleteModal({
  open,
  itemLabel,
  onConfirmYes,
  onCancelNo,
}: ConfirmDeleteModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm deletion"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-5 text-white shadow-2xl">
        <h2 className="text-base font-black text-white">
          Are sure you want to delete?
        </h2>
        {itemLabel && (
          <p className="truncate text-xs text-[#94a3b8]">{itemLabel}</p>
        )}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onCancelNo}
            className="rounded-xl border border-slate-700 bg-[#050914] px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-[#06b6d4]"
          >
            No
          </button>
          <button
            type="button"
            onClick={onConfirmYes}
            className="rounded-xl bg-[#06b6d4] px-4 py-2 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
          >
            Yes
          </button>
        </div>
      </div>
    </div>
  );
}
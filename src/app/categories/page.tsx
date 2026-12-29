"use client";

import React, { useMemo, useState } from "react";
import { Edit3, Loader2, Plus, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import { COLOR_PALETTE, ICON_OPTIONS } from "@/lib/constants";
import type { Category, CategoryType } from "@/types/finance";

export default function CategoriesPage() {
  const { categories, refresh, notify } = useFinance();

  const [activeTab, setActiveTab] = useState<CategoryType>("expense");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<CategoryType>("expense");
  const [icon, setIcon] = useState("tag");
  const [color, setColor] = useState("#2563EB");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(
    () => categories.filter((c) => c.type === activeTab),
    [categories, activeTab]
  );

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType(activeTab);
    setIcon(activeTab === "income" ? "sparkles" : "tag");
    setColor(activeTab === "income" ? "#059669" : "#2563EB");
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setType(cat.type);
    setIcon(cat.icon);
    setColor(cat.color);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    if (!name.trim()) {
      setFormError("กรุณากรอกชื่อหมวดหมู่");
      return;
    }

    setSaving(true);
    try {
      const payload = { name: name.trim(), type, icon, color };
      if (editing) {
        await apiRequest(`/api/categories/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify("แก้ไขหมวดหมู่เรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/categories", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify("เพิ่มหมวดหมู่ใหม่เรียบร้อยแล้ว");
      }
      setModalOpen(false);
      await refresh(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "บันทึกหมวดหมู่ไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingCat || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/categories/${deletingCat.id}`, { method: "DELETE" });
      notify("ลบหมวดหมู่เรียบร้อยแล้ว");
      setDeletingCat(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบหมวดหมู่ไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="หมวดหมู่"
      subtitle="จัดการหมวดหมู่รายรับและรายจ่าย ปรับแต่งสีและไอคอนได้ตามต้องการ"
      headerAction={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>เพิ่มหมวดหมู่</span>
        </button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-200/60 dark:bg-slate-800 max-w-sm">
          <button
            type="button"
            onClick={() => setActiveTab("expense")}
            className={`min-h-[42px] rounded-xl text-sm font-semibold transition-all ${
              activeTab === "expense"
                ? "bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            รายจ่าย ({categories.filter((c) => c.type === "expense").length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("income")}
            className={`min-h-[42px] rounded-xl text-sm font-semibold transition-all ${
              activeTab === "income"
                ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            รายรับ ({categories.filter((c) => c.type === "income").length})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((cat) => (
            <div
              key={cat.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: cat.color }}
                >
                  <IconGlyph name={cat.icon} className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {cat.name}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {cat.is_default ? "หมวดหมู่มาตรฐาน" : "กำหนดเอง"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(cat)}
                  aria-label="แก้ไขหมวดหมู่"
                  className="p-2 rounded-xl text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/15"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingCat(cat)}
                  aria-label="ลบหมวดหมู่"
                  className="p-2 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 max-h-[90dvh] overflow-y-auto border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editing ? "แก้ไขหมวดหมู่" : "เพิ่มหมวดหมู่ใหม่"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {(["expense", "income"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      type === t
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t === "expense" ? "หมวดหมู่รายจ่าย" : "หมวดหมู่รายรับ"}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ชื่อหมวดหมู่ *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น กาแฟ, สัตว์เลี้ยง, เงินปันผล"
                  maxLength={60}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  เลือกสี
                </label>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-8 h-8 rounded-full transition-transform ${
                        color === c ? "ring-2 ring-offset-2 ring-blue-600 scale-110" : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  เลือกไอคอน
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {ICON_OPTIONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setIcon(ic)}
                      className={`h-10 rounded-xl flex items-center justify-center border transition-all ${
                        icon === ic
                          ? "border-blue-600 bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300"
                          : "border-slate-200 dark:border-slate-700 text-slate-500"
                      }`}
                    >
                      <IconGlyph name={ic} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>

              {formError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{formError}</p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{editing ? "บันทึกการแก้ไข" : "เพิ่มหมวดหมู่"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {deletingCat && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeletingCat(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              ลบหมวดหมู่ “{deletingCat.name}”?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              รายการธุรกรรมเก่าที่ใช้หมวดหมู่นี้จะยังคงอยู่ (แสดงเป็นไม่ระบุหมวดหมู่)
            </p>
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setDeletingCat(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {deleting ? "กำลังลบ..." : "ลบหมวดหมู่"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

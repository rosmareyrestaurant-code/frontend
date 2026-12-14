"use client";

import { useSyncExternalStore } from "react";

export type AuthRole = "admin" | "cashier";
type TabRole = AuthRole | "none";

export const ADMIN_AUTH_KEY = "rosemary_admin_session";
export const CASHIER_AUTH_KEY = "rosemary_cashier_session";
/** دور التاب الحالي في sessionStorage — منفصل لكل تاب (الأدمن والكاشير مع بعض) */
const TAB_ROLE_KEY = "rosemary_tab_role";
const ADMIN_AUTH_EVENT = "rosemary_admin_session";

function authKeyForRole(role: AuthRole): string {
  return role === "cashier" ? CASHIER_AUTH_KEY : ADMIN_AUTH_KEY;
}

export function getTabRole(): TabRole | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(TAB_ROLE_KEY);
    return value === "admin" || value === "cashier" || value === "none"
      ? value
      : null;
  } catch {
    return null;
  }
}

function setTabRole(role: TabRole | null) {
  try {
    if (role) window.sessionStorage.setItem(TAB_ROLE_KEY, role);
    else window.sessionStorage.removeItem(TAB_ROLE_KEY);
  } catch {
    /* ignore */
  }
}

function notify() {
  try {
    window.dispatchEvent(new Event(ADMIN_AUTH_EVENT));
  } catch {
    /* ignore */
  }
}

/** حالة دخول التاب الحالي (الجلسة الحقيقية في كوكي HttpOnly على السيرفر) */
export function readAdminAuth(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const tabRole = getTabRole();
    // التاب اللي عمل logout ما يعتبرش نفسه داخل حتى لو دور تاني مسجّل في نفس المتصفح
    if (tabRole === "none") return false;
    if (tabRole) {
      return window.localStorage.getItem(authKeyForRole(tabRole)) === "1";
    }
    // تاب جديد/قبل الترحيل: أي جلسة موجودة تكفي لحد ما /me يحدد الدور
    return (
      window.localStorage.getItem(ADMIN_AUTH_KEY) === "1" ||
      window.localStorage.getItem(CASHIER_AUTH_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function signInAdmin(role: AuthRole = "admin") {
  try {
    setTabRole(role);
    window.localStorage.setItem(authKeyForRole(role), "1");
    notify();
  } catch {
    /* ignore */
  }
}

export function signOutAdmin(role?: AuthRole) {
  try {
    const effective = role ?? getTabRole();
    if (effective === "admin" || effective === "cashier") {
      // نشيل علم الدور ده فقط — علم الدور الآخر يفضل زي ما هو
      window.localStorage.removeItem(authKeyForRole(effective));
    }
    // مهم: نعلّم التاب إنه خرج حتى لو فيه جلسة دور تاني في نفس المتصفح
    setTabRole("none");
    notify();
  } catch {
    /* ignore */
  }
}

/** مسح كل علامات الدخول — تُستخدم فقط لما السيرفر يرفض الجلستين معاً */
export function clearAllAuthFlags() {
  try {
    window.localStorage.removeItem(ADMIN_AUTH_KEY);
    window.localStorage.removeItem(CASHIER_AUTH_KEY);
    setTabRole("none");
    notify();
  } catch {
    /* ignore */
  }
}

let logoutAt = 0;

/** تسجيل خروج مع منع بوابة الداش بورد من التحويل للوجن أثناء الرجوع للهوم */
export function beginAdminLogout(role?: AuthRole) {
  logoutAt = Date.now();
  signOutAdmin(role);
}

export function isRecentLogout(): boolean {
  return Date.now() - logoutAt < 2000;
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener(ADMIN_AUTH_EVENT, onStoreChange);
  const onStorage = (e: StorageEvent) => {
    if (
      e.key === ADMIN_AUTH_KEY ||
      e.key === CASHIER_AUTH_KEY ||
      e.key === null
    ) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(ADMIN_AUTH_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAdminAuth(): boolean {
  return useSyncExternalStore(subscribe, readAdminAuth, () => false);
}

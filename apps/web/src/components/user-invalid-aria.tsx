"use client";
import { useEffect } from "react";

/**
 * Keeps aria-invalid / aria-describedby in step with the visual :user-invalid state, so screen
 * readers hear a field's error only after the user has interacted with it (never on page
 * load), and announces newly-shown errors through one polite live region.
 * Fields opt in by pointing `data-error` at their error message's id (see <Field invalidMessage>).
 * An aria-invalid="true" this script didn't set (server-side errors) is left alone.
 */
export function UserInvalidAria() {
  useEffect(() => {
    const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
    const touched = new WeakSet<Element>(); // fallback interaction tracking

    const isUserInvalid = (el: HTMLInputElement) =>
      supportsUserInvalid ? el.matches(":user-invalid") : touched.has(el) && !el.validity.valid;

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.className = "visually-hidden";
    document.body.append(announcer);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let announcedField: Element | null = null;

    const spoken = (node: Element) => {
      const copy = node.cloneNode(true) as Element;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
    };
    const announce = (el: HTMLInputElement) => {
      const error = el.dataset.error ? document.getElementById(el.dataset.error) : null;
      if (!error) return;
      const label = el.labels?.[0] ? `${spoken(el.labels[0])}: ` : "";
      clearTimeout(timer);
      announcer.textContent = "";
      announcedField = el;
      timer = setTimeout(() => (announcer.textContent = label + spoken(error)), 500);
    };

    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();
    const sync = (target: EventTarget | null, doAnnounce = false) => {
      const el = target as HTMLInputElement | null;
      if (!el?.matches?.("input, select, textarea") || !el.dataset.error) return;
      if (isUserInvalid(el)) {
        if (doAnnounce && !announced.has(el)) {
          announce(el);
          announced.add(el);
        }
        el.setAttribute("aria-invalid", "true");
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
        if (announcedField === el) {
          clearTimeout(timer);
          announcer.textContent = "";
        }
      }
    };

    document.querySelectorAll("input, select, textarea").forEach((el) => sync(el));
    const onBlur = (e: Event) => {
      if (e.target instanceof Element) touched.add(e.target);
      sync(e.target, true);
    };
    const onInput = (e: Event) => {
      if ((e.target as Element | null)?.hasAttribute?.("aria-invalid")) sync(e.target);
    };
    const onChange = (e: Event) => sync(e.target, true);
    const onInvalid = (e: Event) => {
      if (e.target instanceof Element) {
        touched.add(e.target);
        announced.add(e.target);
      }
      sync(e.target);
    };
    // New fields (client navigation, conditional sections) start at aria-invalid="false".
    const observer = new MutationObserver(() =>
      document.querySelectorAll("input[data-error]:not([aria-invalid]), select[data-error]:not([aria-invalid]), textarea[data-error]:not([aria-invalid])").forEach((el) => sync(el)),
    );
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("blur", onBlur, true);
    document.addEventListener("input", onInput);
    document.addEventListener("change", onChange, true);
    document.addEventListener("invalid", onInvalid, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("blur", onBlur, true);
      document.removeEventListener("input", onInput);
      document.removeEventListener("change", onChange, true);
      document.removeEventListener("invalid", onInvalid, true);
      clearTimeout(timer);
      announcer.remove();
    };
  }, []);
  return null;
}

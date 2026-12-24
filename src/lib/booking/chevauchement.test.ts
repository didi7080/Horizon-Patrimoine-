import { describe, expect, it } from "vitest";
import { chevauche } from "@/lib/booking/chevauchement";

describe("chevauche", () => {
  it("détecte un chevauchement partiel", () => {
    expect(chevauche("2026-01-10T09:00:00Z", "2026-01-10T10:00:00Z", "2026-01-10T09:30:00Z", "2026-01-10T11:00:00Z")).toBe(
      true,
    );
  });

  it("détecte un créneau entièrement contenu dans l'occupation", () => {
    expect(chevauche("2026-01-10T09:15:00Z", "2026-01-10T09:45:00Z", "2026-01-10T09:00:00Z", "2026-01-10T10:00:00Z")).toBe(
      true,
    );
  });

  it("ne signale rien quand les créneaux se touchent juste (bornes adjacentes)", () => {
    expect(chevauche("2026-01-10T08:00:00Z", "2026-01-10T09:00:00Z", "2026-01-10T09:00:00Z", "2026-01-10T10:00:00Z")).toBe(
      false,
    );
  });

  it("ne signale rien pour des créneaux disjoints", () => {
    expect(chevauche("2026-01-10T07:00:00Z", "2026-01-10T08:00:00Z", "2026-01-10T09:00:00Z", "2026-01-10T10:00:00Z")).toBe(
      false,
    );
  });
});

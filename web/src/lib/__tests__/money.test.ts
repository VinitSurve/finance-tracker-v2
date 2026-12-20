import { describe, expect, it } from "vitest";
import {
  addMoney,
  computeEqualSplit,
  computePercentageSplit,
  formatDateIN,
  formatINR,
  moneyStr,
  subMoney,
} from "../money";

describe("money & Indian formatting utilities", () => {
  it("avoids floating point drift on classic binary float edge cases", () => {
    expect(moneyStr(addMoney("0.1", "0.2"))).toBe("0.30");
    expect(moneyStr(addMoney("2498.84", "281.00", "2600.00"))).toBe("5379.84");
    expect(moneyStr(subMoney("2533.84", "55.00"))).toBe("2478.84");
  });

  it("formats INR with India-friendly grouping", () => {
    expect(formatINR("2498.84")).toBe("₹2,498.84");
    expect(formatINR("5379.84")).toBe("₹5,379.84");
    expect(formatINR("123456.78")).toBe("₹1,23,456.78");
    expect(formatINR("-60.00")).toBe("-₹60.00");
    expect(formatINR("60", { showSign: true })).toBe("+₹60.00");
  });

  it("formats dates in DD MMM YYYY Asia/Kolkata", () => {
    expect(formatDateIN("2026-12-19T13:16:07+05:30")).toBe("19 Dec 2026");
    expect(formatDateIN("2026-12-19T22:00:00Z")).toBe("20 Dec 2026"); // 03:30 IST next day
  });

  it("splits amounts with exact paise conservation", () => {
    const vadaPav = computeEqualSplit("60.00", 3);
    expect(vadaPav.map((d) => d.toFixed(2))).toEqual(["20.00", "20.00", "20.00"]);

    const uneven = computeEqualSplit("100.00", 3);
    expect(uneven.map((d) => d.toFixed(2))).toEqual(["33.34", "33.33", "33.33"]);
    expect(moneyStr(addMoney(...uneven))).toBe("100.00");

    const pct = computePercentageSplit("100.00", [33.33, 33.33, 33.34]);
    expect(moneyStr(addMoney(...pct))).toBe("100.00");
  });
});

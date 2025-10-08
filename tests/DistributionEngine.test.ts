import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_RECIPIENT = 101;
const ERR_INVALID_AMOUNT = 102;
const ERR_INVALID_RULE = 103;
const ERR_INACTIVE_DISTRIBUTION = 104;
const ERR_INSUFFICIENT_BALANCE = 105;
const ERR_ALREADY_DISTRIBUTED = 106;
const ERR_ORACLE_NOT_SET = 107;
const ERR_REGISTRY_NOT_SET = 108;
const ERR_TOKEN_NOT_SET = 109;
const ERR_INVALID_TIMESTAMP = 110;
const ERR_INVALID_PERIOD = 111;
const ERR_INVALID_THRESHOLD = 112;
const ERR_DISTRIBUTION_NOT_FOUND = 113;
const ERR_INVALID_STATUS = 114;
const ERR_MAX_DISTRIBUTIONS_EXCEEDED = 115;
const ERR_INVALID_NEEDS_SCORE = 116;
const ERR_INVALID_REGION = 117;
const ERR_INVALID_CATEGORY = 118;
const ERR_PAUSED = 119;
const ERR_INVALID_MULTIPLIER = 120;

interface Distribution {
  recipient: string;
  amount: number;
  timestamp: number;
  ruleId: number;
  status: boolean;
  needsScore: number;
  region: string;
  category: string;
  multiplier: number;
}

interface DistributionRule {
  minNeedsScore: number;
  baseMultiplier: number;
  period: number;
  active: boolean;
  threshold: number;
  regionFilter: string | null;
  categoryFilter: string | null;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class DistributionEngineMock {
  state: {
    nextDistributionId: number;
    maxDistributions: number;
    admin: string;
    paused: boolean;
    oracleContract: string | null;
    registryContract: string | null;
    tokenContract: string | null;
    baseAmount: number;
    distributionPeriod: number;
    distributions: Map<number, Distribution>;
    distributionRules: Map<number, DistributionRule>;
    lastDistributions: Map<string, number>;
  } = {
    nextDistributionId: 0,
    maxDistributions: 10000,
    admin: "ST1ADMIN",
    paused: false,
    oracleContract: null,
    registryContract: null,
    tokenContract: null,
    baseAmount: 100,
    distributionPeriod: 144,
    distributions: new Map(),
    distributionRules: new Map(),
    lastDistributions: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1ADMIN";
  tokenTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextDistributionId: 0,
      maxDistributions: 10000,
      admin: "ST1ADMIN",
      paused: false,
      oracleContract: null,
      registryContract: null,
      tokenContract: null,
      baseAmount: 100,
      distributionPeriod: 144,
      distributions: new Map(),
      distributionRules: new Map(),
      lastDistributions: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1ADMIN";
    this.tokenTransfers = [];
  }

  setOracleContract(contract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.oracleContract = contract;
    return { ok: true, value: true };
  }

  setRegistryContract(contract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.registryContract = contract;
    return { ok: true, value: true };
  }

  setTokenContract(contract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.tokenContract = contract;
    return { ok: true, value: true };
  }

  setBaseAmount(amount: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.baseAmount = amount;
    return { ok: true, value: true };
  }

  setDistributionPeriod(period: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (period <= 0) return { ok: false, value: ERR_INVALID_PERIOD };
    this.state.distributionPeriod = period;
    return { ok: true, value: true };
  }

  pause(): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpause(): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.paused = false;
    return { ok: true, value: true };
  }

  createRule(
    minScore: number,
    multiplier: number,
    period: number,
    threshold: number,
    region: string | null,
    category: string | null
  ): Result<number> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (minScore < 0 || minScore > 100) return { ok: false, value: ERR_INVALID_NEEDS_SCORE };
    if (multiplier <= 0 || multiplier > 10) return { ok: false, value: ERR_INVALID_MULTIPLIER };
    if (period <= 0) return { ok: false, value: ERR_INVALID_PERIOD };
    if (threshold <= 0 || threshold > 100) return { ok: false, value: ERR_INVALID_THRESHOLD };
    if (region && (!region || region.length > 50)) return { ok: false, value: ERR_INVALID_REGION };
    if (category && (!category || category.length > 50)) return { ok: false, value: ERR_INVALID_CATEGORY };
    const id = this.state.nextDistributionId;
    this.state.distributionRules.set(id, {
      minNeedsScore: minScore,
      baseMultiplier: multiplier,
      period,
      active: true,
      threshold,
      regionFilter: region,
      categoryFilter: category,
    });
    this.state.nextDistributionId++;
    return { ok: true, value: id };
  }

  updateRule(ruleId: number, active: boolean): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const rule = this.state.distributionRules.get(ruleId);
    if (!rule) return { ok: false, value: ERR_INVALID_RULE };
    this.state.distributionRules.set(ruleId, { ...rule, active });
    return { ok: true, value: true };
  }

  distribute(
    recipient: string,
    ruleId: number,
    needsScore: number,
    region: string,
    category: string
  ): Result<number> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (recipient === this.caller) return { ok: false, value: ERR_INVALID_RECIPIENT };
    const rule = this.state.distributionRules.get(ruleId);
    if (!rule) return { ok: false, value: ERR_INVALID_RULE };
    if (!rule.active) return { ok: false, value: ERR_INACTIVE_DISTRIBUTION };
    if (needsScore < 0 || needsScore > 100) return { ok: false, value: ERR_INVALID_NEEDS_SCORE };
    if (!region || region.length > 50) return { ok: false, value: ERR_INVALID_REGION };
    if (!category || category.length > 50) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (needsScore < rule.minNeedsScore) return { ok: false, value: ERR_INVALID_NEEDS_SCORE };
    if (rule.regionFilter && rule.regionFilter !== region) return { ok: false, value: ERR_INVALID_REGION };
    if (rule.categoryFilter && rule.categoryFilter !== category) return { ok: false, value: ERR_INVALID_CATEGORY };
    const lastTs = this.state.lastDistributions.get(recipient) ?? 0;
    if (this.blockHeight < lastTs + rule.period) return { ok: false, value: ERR_ALREADY_DISTRIBUTED };
    if (this.state.nextDistributionId >= this.state.maxDistributions) return { ok: false, value: ERR_MAX_DISTRIBUTIONS_EXCEEDED };
    if (!this.state.tokenContract) return { ok: false, value: ERR_TOKEN_NOT_SET };
    const amount = this.state.baseAmount * rule.baseMultiplier;
    this.tokenTransfers.push({ amount, from: "contract", to: recipient });
    const id = this.state.nextDistributionId;
    this.state.distributions.set(id, {
      recipient,
      amount,
      timestamp: this.blockHeight,
      ruleId,
      status: true,
      needsScore,
      region,
      category,
      multiplier: rule.baseMultiplier,
    });
    this.state.lastDistributions.set(recipient, this.blockHeight);
    this.state.nextDistributionId++;
    return { ok: true, value: id };
  }

  getDistributionCount(): Result<number> {
    return { ok: true, value: this.state.nextDistributionId };
  }

  getDistribution(id: number): Distribution | null {
    return this.state.distributions.get(id) ?? null;
  }

  getDistributionRule(id: number): DistributionRule | null {
    return this.state.distributionRules.get(id) ?? null;
  }

  getLastDistribution(recipient: string): number | null {
    return this.state.lastDistributions.get(recipient) ?? null;
  }

  isPaused(): boolean {
    return this.state.paused;
  }
}

describe("DistributionEngine", () => {
  let contract: DistributionEngineMock;

  beforeEach(() => {
    contract = new DistributionEngineMock();
    contract.reset();
  });

  it("sets oracle contract successfully", () => {
    const result = contract.setOracleContract("ST2ORACLE");
    expect(result.ok).toBe(true);
    expect(contract.state.oracleContract).toBe("ST2ORACLE");
  });

  it("rejects set oracle by non-admin", () => {
    contract.caller = "ST3USER";
    const result = contract.setOracleContract("ST2ORACLE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets registry contract successfully", () => {
    const result = contract.setRegistryContract("ST3REGISTRY");
    expect(result.ok).toBe(true);
    expect(contract.state.registryContract).toBe("ST3REGISTRY");
  });

  it("sets token contract successfully", () => {
    const result = contract.setTokenContract("ST4TOKEN");
    expect(result.ok).toBe(true);
    expect(contract.state.tokenContract).toBe("ST4TOKEN");
  });

  it("sets base amount successfully", () => {
    const result = contract.setBaseAmount(200);
    expect(result.ok).toBe(true);
    expect(contract.state.baseAmount).toBe(200);
  });

  it("rejects invalid base amount", () => {
    const result = contract.setBaseAmount(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("sets distribution period successfully", () => {
    const result = contract.setDistributionPeriod(288);
    expect(result.ok).toBe(true);
    expect(contract.state.distributionPeriod).toBe(288);
  });

  it("pauses successfully", () => {
    const result = contract.pause();
    expect(result.ok).toBe(true);
    expect(contract.state.paused).toBe(true);
  });

  it("unpauses successfully", () => {
    contract.pause();
    const result = contract.unpause();
    expect(result.ok).toBe(true);
    expect(contract.state.paused).toBe(false);
  });

  it("creates rule successfully", () => {
    const result = contract.createRule(50, 2, 144, 75, "RegionA", "Food");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const rule = contract.getDistributionRule(0);
    expect(rule?.minNeedsScore).toBe(50);
    expect(rule?.baseMultiplier).toBe(2);
    expect(rule?.period).toBe(144);
    expect(rule?.threshold).toBe(75);
    expect(rule?.regionFilter).toBe("RegionA");
    expect(rule?.categoryFilter).toBe("Food");
  });

  it("rejects invalid min score in rule", () => {
    const result = contract.createRule(101, 2, 144, 75, null, null);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_NEEDS_SCORE);
  });

  it("updates rule successfully", () => {
    contract.createRule(50, 2, 144, 75, null, null);
    const result = contract.updateRule(0, false);
    expect(result.ok).toBe(true);
    const rule = contract.getDistributionRule(0);
    expect(rule?.active).toBe(false);
  });

  it("rejects update non-existent rule", () => {
    const result = contract.updateRule(99, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_RULE);
  });

  it("rejects distribution when paused", () => {
    contract.pause();
    const result = contract.distribute("ST5RECIPIENT", 0, 60, "RegionA", "Food");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PAUSED);
  });

  it("rejects distribution to self", () => {
    contract.setTokenContract("ST4TOKEN");
    contract.createRule(50, 2, 144, 75, null, null);
    const result = contract.distribute("ST1ADMIN", 0, 60, "RegionA", "Food");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_RECIPIENT);
  });

  it("rejects distribution with low needs score", () => {
    contract.setTokenContract("ST4TOKEN");
    contract.createRule(50, 2, 144, 75, null, null);
    const result = contract.distribute("ST5RECIPIENT", 0, 40, "RegionA", "Food");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_NEEDS_SCORE);
  });

  it("gets distribution count correctly", () => {
    const result = contract.getDistributionCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
  });

  it("checks paused status", () => {
    expect(contract.isPaused()).toBe(false);
    contract.pause();
    expect(contract.isPaused()).toBe(true);
  });

  it("uses Clarity types for parameters", () => {
    const amount = uintCV(100);
    expect(amount.value).toEqual(BigInt(100));
  });
});
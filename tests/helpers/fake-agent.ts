import type {
  ArmRequest,
  ArmResult,
  Probe,
  PreviewRunner,
  SuggestRequest,
} from "../../src/core/previews/types";
export class FakeAgent implements PreviewRunner {
  calls: ArmRequest[] = [];
  suggestions = 0;
  probeResult: Probe = {
    available: true,
    version: "1.0",
    authenticated: true,
    resolvedModel: "model-1",
    capabilities: true,
  };
  handler?: (request: ArmRequest, signal: AbortSignal) => Promise<ArmResult>;
  async probe() {
    return this.probeResult;
  }
  async runArm(request: ArmRequest, signal: AbortSignal): Promise<ArmResult> {
    this.calls.push(request);
    if (this.handler) return this.handler(request, signal);
    return {
      status: "complete",
      output: request.arm,
      actualModel: request.model,
      agentVersion: "1.0",
      activationEvidence: request.arm === "treatment" ? ["native:test"] : [],
      referenceReads: [],
    };
  }
  async suggestPrompt(request: SuggestRequest, signal: AbortSignal) {
    void request;
    signal.throwIfAborted();
    this.suggestions++;
    return "Explain how a queue works.";
  }
}

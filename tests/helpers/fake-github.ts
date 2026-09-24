import type {
  HttpRequest,
  HttpResponse,
  HttpTransport,
} from "../../src/core/repositories/github";

type Queued = HttpResponse | Error;

export class FakeGitHub {
  readonly requests: HttpRequest[] = [];
  private queued: Queued[] = [];

  readonly transport: HttpTransport = async (request) => {
    this.requests.push(request);
    const response = this.queued.shift();
    if (!response) throw new Error("No fake GitHub response queued");
    if (response instanceof Error) throw response;
    return response;
  };

  respond(
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
    url = "https://api.github.com/test",
  ) {
    this.queued.push({
      status,
      headers,
      body:
        body instanceof Uint8Array
          ? body
          : new TextEncoder().encode(JSON.stringify(body)),
      url,
    });
  }

  fail(message = "offline") {
    this.queued.push(new Error(message));
  }
}

export function githubRepository(
  overrides: Partial<Record<string, unknown>> = {},
) {
  return {
    id: 101,
    name: "skill-pack",
    full_name: "octo/skill-pack",
    owner: { login: "octo" },
    html_url: "https://github.com/octo/skill-pack",
    description: "Useful skills",
    default_branch: "main",
    topics: ["agents", "skills"],
    archived: false,
    ...overrides,
  };
}

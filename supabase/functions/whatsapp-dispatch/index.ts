import { createWhatsappDispatchHandler } from './handler.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const handler = createWhatsappDispatchHandler({
  env: Deno.env,
});

Deno.serve(handler);

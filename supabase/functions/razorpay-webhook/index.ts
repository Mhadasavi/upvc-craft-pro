import { createRazorpayWebhookHandler } from './handler.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const handler = createRazorpayWebhookHandler({
  env: Deno.env,
});

Deno.serve(handler);

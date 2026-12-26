export async function onRequest(context: {
  request: Request;
  env: Env;
}): Promise<Response> {
  if (context.request.headers.get("Upgrade") !== "websocket") {
    return new Response("Upgrade required", { status: 426 });
  }
  return context.env.GAME_SERVER.getByName("grid").fetch(context.request);
}

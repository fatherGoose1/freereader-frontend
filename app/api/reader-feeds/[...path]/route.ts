import { readerProxy } from "../../readerProxy";

export const runtime = "nodejs";
export const maxDuration = 60;
const proxy = readerProxy("feeds");
export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE };

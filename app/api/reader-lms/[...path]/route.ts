import { readerProxy } from "../../readerProxy";

export const runtime = "nodejs";
export const maxDuration = 300;
const proxy = readerProxy("lms");
export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE };

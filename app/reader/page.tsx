import { permanentRedirect } from "next/navigation";

export default function ReaderPage() {
  permanentRedirect("/reader/audiobooks");
}

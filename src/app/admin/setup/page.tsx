import { view, type ViewProps } from "@/views";

export { generateMetadata } from "@/views/pages/admin/setup";

// A route only. What it shows is the "admin.setup" view, which a client may replace in theme/views.ts.
const View = view("admin.setup");

export default function Route(props: ViewProps<"admin.setup">) {
  return <View {...props} />;
}

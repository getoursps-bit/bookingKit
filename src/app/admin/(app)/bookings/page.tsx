import { view, type ViewProps } from "@/views";

export { generateMetadata } from "@/views/pages/admin/bookings";

// A route only. What it shows is the "admin.bookings" view, which a client may replace in theme/views.ts.
const View = view("admin.bookings");

export default function Route(props: ViewProps<"admin.bookings">) {
  return <View {...props} />;
}

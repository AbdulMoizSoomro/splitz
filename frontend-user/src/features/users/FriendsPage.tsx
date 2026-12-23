import DashboardLayout from "../../components/layout/DashboardLayout";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import UserSearch from "./UserSearch";
import FriendRequestsList from "./FriendRequestsList";
import FriendsList from "./FriendsList";

const FriendsPage = () => {
  return (
    <DashboardLayout breadcrumbs={[{ label: "Friends" }]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Friends & Balances</h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Main Content: Friends & Balances */}
          <div className="lg:col-span-2 space-y-6">
            <FriendsList />
          </div>

          {/* Sidebar: Find Friends & Friend Requests */}
          <div className="space-y-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Find Friends</CardTitle>
              </CardHeader>
              <CardContent>
                <UserSearch />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Friend Requests</CardTitle>
              </CardHeader>
              <CardContent>
                <FriendRequestsList />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default FriendsPage;

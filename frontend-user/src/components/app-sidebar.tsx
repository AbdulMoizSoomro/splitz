import * as React from "react"
import { Link, useLocation } from "react-router-dom"
import { Home, Users, UsersRound, Activity, Settings, LogOut } from "lucide-react"
import { toast } from "sonner"
import { authService } from "../features/auth/authService"

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { isActivePath } from "@/lib/navigation"

const navItems = [
  {
    title: "Splitz",
    items: [
      {
        title: "Dashboard",
        url: "/",
        icon: Home,
      },
      {
        title: "Friends",
        url: "/friends",
        icon: Users,
      },
      {
        title: "Groups",
        url: "/groups",
        icon: UsersRound,
      },
      {
        title: "Activity",
        url: "/activity",
        icon: Activity,
      },
      {
        title: "Settings",
        url: "/settings",
        icon: Settings,
      },
    ],
  },
]

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const location = useLocation()

  const handleLogout = async () => {
    try {
      await authService.logout()
    } catch {
      toast.error("Could not log out. Check your connection and try again.")
    }
  }

  return (
    <Sidebar {...props}>
      <SidebarHeader className="h-16 flex items-center justify-center border-b border-sidebar-border">
        <p className="text-xl font-bold text-brand">Splitz</p>
      </SidebarHeader>
      <SidebarContent>
        {navItems.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>Menu</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      isActive={isActivePath(location.pathname, item.url)}
                      render={<Link to={item.url} />}
                    >
                      <item.icon className="w-5 h-5 mr-2" />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarRail />
      <SidebarGroup className="mt-auto">
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => void handleLogout()}
                className="text-negative hover:bg-negative/10 hover:text-negative"
              >
                <LogOut className="w-5 h-5 mr-2" />
                <span>Logout</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </Sidebar>
  )
}

"use client"

import { ArrowUp01Icon, LogoutIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Button } from "@/core/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { getInitials } from "@/core/lib/utils"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

export function ApplicantAccountMenu({ name, email }: { name: string; email: string }) {
	const signOut = useSignOutMutation()
	const displayName = name || "Your account"

	return (
		<div className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-40">
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							type="button"
							variant="outline"
							className="bg-card dark:bg-card hover:bg-muted dark:hover:bg-muted h-12 max-w-56 gap-2 pr-3 pl-2 shadow-sm"
							aria-label={name ? `Account menu for ${name}` : "Account menu"}
						/>
					}
				>
					<Avatar aria-hidden="true">
						<AvatarFallback>{getInitials(name || email) || "?"}</AvatarFallback>
					</Avatar>
					<span className="hidden truncate sm:inline">{displayName}</span>
					<HugeiconsIcon
						icon={ArrowUp01Icon}
						className="text-muted-foreground size-4"
						aria-hidden
					/>
				</DropdownMenuTrigger>

				<DropdownMenuContent
					side="top"
					align="end"
					sideOffset={8}
					className="w-64 max-w-(--available-width)"
				>
					<DropdownMenuGroup>
						<DropdownMenuLabel className="space-y-1 px-2 py-2">
							<div className="text-popover-foreground truncate text-sm font-medium">
								{displayName}
							</div>
							<div className="truncate font-normal" title={email}>
								{email}
							</div>
						</DropdownMenuLabel>
						<DropdownMenuSeparator />
						<DropdownMenuItem
							className="focus:bg-muted min-h-10 px-2"
							closeOnClick={false}
							disabled={signOut.isPending}
							onClick={() => signOut.mutate()}
						>
							<HugeiconsIcon icon={LogoutIcon} aria-hidden />
							{signOut.isPending ? "Signing out…" : "Sign out"}
						</DropdownMenuItem>
					</DropdownMenuGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	)
}

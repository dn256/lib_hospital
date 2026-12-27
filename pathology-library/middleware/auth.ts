// Middleware to check authentication and role-based access
export default defineNuxtRouteMiddleware(async (to, from) => {
    // Supabase stores the browser session in localStorage in this application.
    // Defer the guard to hydration so a direct reload can recover that session.
    if (import.meta.server) return

    const { user, profile, loadProfile } = useAuth()
    const supabase = useSupabaseClient()

    // Try to recover session if user state is empty
    if (!user.value) {
        const { data } = await supabase.auth.getSession()
        if (data.session?.user) {
            user.value = data.session.user
        }
    }

    // After a password-reset link, the new password comes first.
    if (user.value && useState('password-recovery', () => '').value === 'ready') {
        return navigateTo('/login')
    }

    // If still no user after session recovery, redirect to login
    if (!user.value) {
        return navigateTo({
            path: '/login',
            query: { redirect: to.fullPath }
        })
    }

    // Routes limited to specific roles. The database enforces the same rules.
    const restrictedRoutes = [
        { path: '/admin', roles: ['admin', 'editor', 'reviewer'] },
        { path: '/reviewer', roles: ['admin', 'editor', 'reviewer'] },
        { path: '/cases/new', roles: ['admin', 'editor'] },
    ]
    const restricted = restrictedRoutes.find(route => to.path === route.path || to.path.startsWith(`${route.path}/`))

    if (restricted) {
        // Load profile if not available
        if (!profile.value) {
            await loadProfile()
        }

        const userRole = profile.value?.role || 'viewer'

        if (!restricted.roles.includes(userRole)) {
            // User doesn't have permission
            return navigateTo('/')
        }
    }
})

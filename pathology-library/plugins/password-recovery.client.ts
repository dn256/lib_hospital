// A password-reset email signs the reader in and puts the result in the address.
// Read it before the Supabase client removes it, so that the login page can ask
// for a new password (or say that the link has expired).
export default defineNuxtPlugin({
    name: 'password-recovery',
    enforce: 'pre',
    setup() {
        const result = new URLSearchParams(window.location.hash.slice(1))
        const recovery = useState<'' | 'ready' | 'expired'>('password-recovery', () => '')
        if (result.get('type') === 'recovery') recovery.value = 'ready'
        else if (result.get('error_code') === 'otp_expired') recovery.value = 'expired'
    }
})

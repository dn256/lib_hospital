<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const route = useRoute()
const router = useRouter()
const { user, profile, signOut } = useAuth()
const { canAccessAdmin, canCreateCase } = usePermissions()
const mobileMenuOpen = ref(false)
const embedded = computed(() => route.query.embed === '1')
const isWorkspace = computed(() => route.path === '/workspace')
const isLibrary = computed(() => route.path === '/library' || route.path.startsWith('/cases/'))

const { english, tr, changeLanguage } = useLibraryLanguage()

// Five sources. The WHO index and the image galleries are tabs of the Atlas.
const navItems = [
  { title: 'Ca bệnh', icon: 'mdi-bookshelf', to: '/library' },
  { title: 'Atlas', icon: 'mdi-microscope', to: '/atlas' },
  { title: 'Hóa mô miễn dịch', icon: 'mdi-test-tube', to: '/hmmd' },
  { title: 'Mã ICD-O', icon: 'mdi-code-tags', to: '/icdo' },
  { title: 'Tài liệu', icon: 'mdi-file-document-multiple-outline', to: '/documents' },
]
const atlasItems = [
  { title: 'Tìm theo hình thái', to: '/atlas?view=morphology' },
  { title: 'Phân loại WHO', to: '/atlas?view=who' },
  { title: 'Kho ảnh', to: '/atlas?view=images' },
]

const searchTerm = ref('')
const submitSearch = async () => {
  const q = searchTerm.value.trim()
  await router.push({ path: '/search', query: q ? { q } : {} })
  searchTerm.value = ''
}
watch(() => route.fullPath, () => { mobileMenuOpen.value = false })

const displayName = computed(() => profile.value?.display_name || user.value?.email?.split('@')[0] || 'Người học')
const isActive = (to: string) => to === '/library' ? isLibrary.value : route.path === to
const isAtlasView = (to: string) => route.path === '/atlas' && to.endsWith(`view=${route.query.view}`)

const handleLogout = async () => {
  await signOut()
  await router.push('/login')
}
</script>

<template>
  <div class="library-shell" :class="{ embedded, 'workspace-shell': isWorkspace }">
    <AnimatedBackground v-if="!isWorkspace" />
    <header v-if="!embedded" class="library-header">
      <NuxtLink to="/" class="brand" :aria-label="tr('Về trang chủ PathologyLib')">
        <span class="brand-mark"><v-icon size="23">mdi-microscope</v-icon></span>
        <span class="brand-copy">
          <strong>PathologyLib</strong>
          <small>{{ tr('Học tập giải phẫu bệnh') }}</small>
        </span>
      </NuxtLink>

      <nav class="desktop-nav" :aria-label="tr('Điều hướng chính')">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="header-link"
          :class="{ active: isActive(item.to) }"
          :aria-current="isActive(item.to) ? 'page' : undefined"
        >
          {{ tr(item.title) }}
        </NuxtLink>
      </nav>

      <div class="header-actions">
        <form v-if="route.path !== '/' && route.path !== '/search'" class="header-search" role="search" @submit.prevent="submitSearch">
          <v-icon size="18">mdi-magnify</v-icon>
          <input v-model="searchTerm" type="search" maxlength="160" :placeholder="tr('Tìm trong mọi kho')" :aria-label="tr('Tìm trong mọi kho')">
        </form>
        <v-btn
          to="/search"
          class="search-button"
          icon="mdi-magnify"
          variant="text"
          color="white"
          size="small"
          :aria-label="tr('Tìm trong mọi kho')"
          :title="tr('Tìm trong mọi kho')"
        />
        <v-btn
          to="/workspace"
          class="split-button"
          variant="text"
          color="white"
          size="small"
          prepend-icon="mdi-view-split-vertical"
          :title="tr('Mở hai kho cạnh nhau để đối chiếu')"
        >
          {{ tr('Đa nhiệm') }}
        </v-btn>
        <v-btn
          v-if="canCreateCase && isLibrary"
          to="/cases/new"
          class="create-case-button"
          color="accent"
          variant="flat"
          size="small"
          prepend-icon="mdi-plus"
          :aria-label="tr('Tạo ca bệnh mới')"
          :title="tr('Tạo ca bệnh mới')"
        >
          <span class="create-case-label">{{ tr('Tạo ca') }}</span>
        </v-btn>
        <v-btn
          v-if="canAccessAdmin"
          to="/admin"
          class="admin-button"
          icon="mdi-shield-crown"
          variant="text"
          color="#ffb74d"
          size="small"
          :title="tr('Quản trị thư viện')"
          :aria-label="tr('Quản trị thư viện')"
        />
        <v-menu>
          <template #activator="{ props }">
            <v-btn v-bind="props" variant="text" class="account-button">
              <v-avatar size="30" color="accent" class="mr-2">
                <span class="account-initial">{{ displayName.charAt(0).toUpperCase() }}</span>
              </v-avatar>
              <span class="account-name">{{ displayName }}</span>
              <v-icon end size="16">mdi-chevron-down</v-icon>
            </v-btn>
          </template>
          <v-list density="compact" min-width="210">
            <v-list-item
              v-if="canCreateCase && isLibrary"
              to="/cases/new"
              prepend-icon="mdi-plus-circle"
              :title="tr('Tạo ca bệnh mới')"
            />
            <v-list-item v-if="canAccessAdmin" to="/admin" prepend-icon="mdi-shield-crown" :title="tr('Quản trị')" />
            <v-list-item
              prepend-icon="mdi-translate"
              :title="english ? tr('Chuyển sang tiếng Việt') : 'Switch to English'"
              @click="changeLanguage"
            />
            <v-list-item prepend-icon="mdi-logout" :title="tr('Đăng xuất')" @click="handleLogout" />
          </v-list>
        </v-menu>
        <v-btn
          class="mobile-menu-button"
          icon="mdi-menu"
          variant="text"
          color="white"
          size="small"
          :title="tr('Mở điều hướng')"
          :aria-label="tr('Mở điều hướng')"
          :aria-expanded="mobileMenuOpen"
          @click="mobileMenuOpen = !mobileMenuOpen"
        />
      </div>

      <nav v-if="mobileMenuOpen" class="mobile-nav" :aria-label="tr('Điều hướng di động')" @keydown.esc="mobileMenuOpen = false">
        <NuxtLink
          v-if="canCreateCase && isLibrary"
          to="/cases/new"
          class="mobile-link mobile-create-link"
          @click="mobileMenuOpen = false"
        >
          <v-icon size="18">mdi-plus-circle</v-icon>
          {{ tr('Tạo ca bệnh mới') }}
        </NuxtLink>
        <template v-for="item in navItems" :key="item.to">
          <NuxtLink :to="item.to" class="mobile-link" :aria-current="isActive(item.to) ? 'page' : undefined">
            <v-icon size="18">{{ item.icon }}</v-icon>
            {{ tr(item.title) }}
          </NuxtLink>
          <template v-if="item.to === '/atlas'">
            <NuxtLink
              v-for="view in atlasItems"
              :key="view.to"
              :to="view.to"
              class="mobile-link mobile-sublink"
              :aria-current="isAtlasView(view.to) ? 'page' : undefined"
            >
              {{ tr(view.title) }}
            </NuxtLink>
          </template>
        </template>
        <NuxtLink to="/workspace" class="mobile-link mobile-separate" :aria-current="isWorkspace ? 'page' : undefined">
          <v-icon size="18">mdi-view-split-vertical</v-icon>
          {{ tr('Đa nhiệm') }}
        </NuxtLink>
      </nav>
    </header>

    <main class="library-main">
      <slot />
    </main>

    <footer v-if="!embedded && !isWorkspace" class="library-footer">
      <span>{{ tr('PathologyLib · Không gian học tập GPB') }}</span>
      <span>{{ tr('Chỉ dùng cho học tập, không thay thế chẩn đoán chuyên khoa.') }}</span>
    </footer>
  </div>
</template>

<style scoped>
.library-shell {
  min-height: 100vh;
  position: relative;
  isolation: isolate;
  overflow: clip;
  background:
    radial-gradient(circle at 20% 80%, rgba(201, 162, 39, .13), transparent 50%) fixed,
    linear-gradient(135deg, #0f172a 0%, #1e3a5f 50%, #1a365d 100%) fixed;
  color: var(--ink);
}

.library-header {
  position: sticky;
  top: 0;
  z-index: 100;
  min-height: 68px;
  padding: 0 28px;
  display: grid;
  grid-template-columns: auto max-content minmax(0, 1fr);
  align-items: center;
  gap: 24px;
  background: #102f43;
  border-bottom: 3px solid #c9a227;
  box-shadow: 0 5px 18px rgba(17, 38, 54, 0.16);
}

.brand,
.header-link,
.mobile-link {
  text-decoration: none;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  width: fit-content;
}

.brand-mark {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  color: #102f43;
  background: #d4af37;
  border-radius: 6px;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-copy strong {
  color: #fff;
  font: 700 1.05rem var(--font-body);
}

.brand-copy small {
  margin-top: 4px;
  color: #b9cad4;
  font-size: .75rem;
}

.desktop-nav {
  display: flex;
  align-items: stretch;
  justify-content: flex-start;
  height: 65px;
}

.header-link {
  position: relative;
  padding: 0 16px;
  display: inline-flex;
  align-items: center;
  color: #c6d4dc;
  font-size: 0.95rem;
  font-weight: 600;
  white-space: nowrap;
}

.header-link::after {
  content: '';
  position: absolute;
  right: 15px;
  bottom: 0;
  left: 15px;
  height: 3px;
  background: transparent;
}

.header-link:hover,
.header-link.active {
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
}

.header-link.active::after {
  background: #d4af37;
}

.header-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.header-search {
  width: 300px;
  min-width: 90px;
  flex: 0 1 auto;
  height: 38px;
  margin-right: 6px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: #c6d4dc;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 6px;
}

.header-search:focus-within {
  border-color: #f0cb58;
}

.header-search input {
  min-width: 0;
  flex: 1;
  color: #fff;
  background: transparent;
  border: 0;
  outline: none;
  font: 400 0.9rem var(--font-body);
}

.header-search input::placeholder {
  color: #c6d4dc;
  opacity: 1;
}

.header-actions :deep(.v-btn) {
  flex: none;
}

.header-actions :deep(.v-btn--size-small) {
  font-size: 0.9rem;
}

.search-button {
  display: none;
}

.create-case-button {
  min-width: 92px;
  color: #102f43;
  font-weight: 800;
  letter-spacing: 0;
  text-transform: none;
}

.account-button {
  color: #fff;
  text-transform: none;
}

.account-initial {
  color: #102f43;
  font-weight: 800;
}

.account-name {
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mobile-menu-button,
.mobile-nav {
  display: none;
}

.library-main {
  position: relative;
  z-index: 2;
  min-height: calc(100vh - 122px);
}

.library-main { position: relative; z-index: 2; }
.library-shell.embedded .library-main { min-height: 100dvh; }
.library-shell.workspace-shell .library-main { min-height: calc(100dvh - 68px); }

.library-footer {
  position: relative;
  z-index: 2;
  min-height: 54px;
  padding: 15px 28px;
  display: flex;
  justify-content: space-between;
  gap: 20px;
  color: #d3dee4;
  background: #102f43;
  font-size: 0.78rem;
}

@media (max-width: 1400px) {
  .account-name {
    display: none;
  }
}

@media (max-width: 1160px) {
  .library-header {
    grid-template-columns: auto 1fr;
  }

  .desktop-nav {
    display: none;
  }

  .mobile-menu-button,
  .search-button {
    display: inline-flex;
  }

  .header-search,
  .split-button {
    display: none;
  }

  .create-case-button {
    min-width: 36px;
    width: 36px;
    padding: 0;
  }

  .create-case-label {
    display: none;
  }

  .mobile-nav {
    position: absolute;
    top: 68px;
    right: 14px;
    width: min(280px, calc(100vw - 28px));
    padding: 8px;
    display: grid;
    gap: 3px;
    background: #fff;
    border: 1px solid #d7e0e5;
    border-radius: 6px;
    box-shadow: 0 14px 38px rgba(17, 38, 54, 0.22);
  }

  .mobile-link {
    padding: 11px 12px;
    display: flex;
    align-items: center;
    gap: 10px;
    color: #17364a;
    border-radius: 4px;
    font-size: 0.9rem;
    font-weight: 600;
  }

  .mobile-link[aria-current] {
    background: #e3eef0;
  }

  .mobile-sublink {
    padding: 8px 12px 8px 40px;
    font-size: 0.875rem;
    font-weight: 500;
  }

  .mobile-separate {
    margin-top: 5px;
    border-top: 1px solid #d7e0e5;
    border-radius: 0 0 4px 4px;
  }

  .mobile-link:hover {
    background: #eef4f6;
  }

  .mobile-create-link {
    color: #102f43;
    background: #f4d769;
    font-weight: 800;
  }

  .mobile-create-link:hover {
    background: #eac64c;
  }
}

@media (max-width: 640px) {
  .library-header {
    min-height: 62px;
    padding: 0 14px;
    gap: 8px;
  }

  /* Both links are also in the account menu. */
  .create-case-button,
  .admin-button {
    display: none;
  }

  .account-button {
    min-width: 0;
    padding: 0 6px;
  }

  .brand-copy small,
  .account-name {
    display: none;
  }

  .mobile-nav {
    top: 62px;
  }

  .library-footer {
    padding: 14px;
    flex-direction: column;
    gap: 4px;
  }
}
</style>

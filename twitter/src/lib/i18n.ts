import i18n from "i18next"
import { initReactI18next } from "react-i18next"

const resources = {
  en: {
    translation: {
      home: "Home",
      explore: "Explore",
      notifications: "Notifications",
      messages: "Messages",
      bookmarks: "Bookmarks",
      profile: "Profile",
      post: "Post",
      more: "More",
      settings: "Settings",
      logout: "Log out"
    }
  },
  fr: {
    translation: {
      home: "Accueil",
      explore: "Explorer",
      notifications: "Notifications",
      messages: "Messages",
      bookmarks: "Signets",
      profile: "Profil",
      post: "Publier",
      more: "Plus",
      settings: "Paramètres",
      logout: "Déconnexion"
    }
  },
  hi: {
    translation: {
      home: "होम",
      explore: "एक्सप्लोर",
      notifications: "सूचनाएँ",
      messages: "संदेश",
      bookmarks: "बुकमार्क",
      profile: "प्रोफ़ाइल",
      post: "पोस्ट",
      more: "अधिक",
      settings: "सेटिंग्स",
      logout: "लॉग आउट"
    }
  },
  es: {
    translation: {
      home: "Inicio",
      explore: "Explorar",
      notifications: "Notificaciones",
      messages: "Mensajes",
      bookmarks: "Guardados",
      profile: "Perfil",
      post: "Publicar",
      more: "Más",
      settings: "Configuración",
      logout: "Cerrar sesión"
    }
  },
  pt: {
    translation: {
      home: "Início",
      explore: "Explorar",
      notifications: "Notificações",
      messages: "Mensagens",
      bookmarks: "Itens salvos",
      profile: "Perfil",
      post: "Postar",
      more: "Mais",
      settings: "Configurações",
      logout: "Sair"
    }
  },
  zh: {
    translation: {
      home: "主页",
      explore: "探索",
      notifications: "通知",
      messages: "私信",
      bookmarks: "书签",
      profile: "个人资料",
      post: "发布",
      more: "更多",
      settings: "设置",
      logout: "退出登录"
    }
  }
}

i18n.use(initReactI18next).init({
  resources,
  lng: "en",
  interpolation: {
    escapeValue: false
  }
})

export default i18n

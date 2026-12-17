// Firebase 設定（老師在 Firebase 主控台「專案設定 → 你的應用程式」複製過來的那一段）。
// 這些值本來就是公開的（每個打開網頁的人都看得到），真正的保護是 Firebase 的「資料庫規則」：
// 只有老師的 Google 帳號可以看學生畫面和開啟紀錄。
// 還沒設定時是 null：網頁照常使用，只是不會回報。
window.KIBO_FIREBASE = {
  apiKey: 'AIzaSyD6Bj1qDu82k48YZ30i5cF5cOWYaxdHI24',
  authDomain: 'kibo-blocks.firebaseapp.com',
  databaseURL: 'https://kibo-blocks-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'kibo-blocks',
  storageBucket: 'kibo-blocks.firebasestorage.app',
  messagingSenderId: '459962144659',
  appId: '1:459962144659:web:4bb3d1aaa9cbf345dc7a66',
};

// 學生把積木存到「自己的」Google 雲端硬碟用的用戶端 ID（公開資料，不是密碼）。空白 = 不顯示這個功能，只存在自己的裝置
window.KIBO_GOOGLE_CLIENT = '459962144659-426get69f3q0k1m4pjdsroh8h1ksgeld.apps.googleusercontent.com';

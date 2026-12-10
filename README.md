# leos-private-volleyball-court
A private volleyball court, just for Leo.

## 夜晚背景音樂

[《Moonlight》— Scott Buckley](https://www.scottbuckley.com.au/library/moonlight/) 使用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授權。遊戲版將全曲轉為單聲道 MP3，並依球場時段調整播放音量。

## 互動音效

音檔收在 `assets/sounds/`。以下 Freesound 錄音採 CC0，遊戲版已剪輯及調整音量。

| 用途 | 原錄音 |
| --- | --- |
| 黑貓喵叫 | [skymary](https://freesound.org/people/skymary/sounds/412017/) |
| 樹葉搖動 | [SierraHWills](https://freesound.org/people/SierraHWills/sounds/368453/) |
| 漂流瓶水花 | [vibe_crc](https://freesound.org/people/vibe_crc/sounds/50623/) |
| 防水背包拉鍊 | [MkHonorable](https://freesound.org/people/MkHonorable/sounds/862430/) |
| 信紙與日誌 | [Beussa](https://freesound.org/people/Beussa/sounds/749880/) |
| 香檳杯氣泡 | [jonsept](https://freesound.org/people/jonsept/sounds/579105/) |
| 香檳軟木塞 | [KenRT](https://freesound.org/people/KenRT/sounds/392624/) |
| 香檳倒入杯中 | [13F_Panska_Tlolkova_Matilda](https://freesound.org/people/13F_Panska_Tlolkova_Matilda/sounds/378333/) |
| 雨聲 | [Garuda1982](https://freesound.org/people/Garuda1982/sounds/757276/) |
| 遠雷 | [sarson](https://freesound.org/people/sarson/sounds/195522/) |

點擊彩虹時的短音為合成音效。

## Mr. Reply 信件（開發分支）

開啟 dev.html 的「Mr. Reply 信件」，選「召喚 Mr. Reply」，等牠落在岸邊岩石。點牠選「交付紙條」。「測試紙條交付」可在開發存檔內產生一張測試紙。需要測試斷線時先按「模擬下一次傳送失敗」。寄出後用模擬收信匣安排返航；重新整理後可選第 31 天回到海岸。原始船信、收到的信和漂流瓶內容不在選擇清單內。

正式收信服務需由專案擁有者設定：

1. 建立專用的 Supabase 專案。在 SQL Editor 執行本分支的 supabase/seabird.sql 一次。
2. 開啟 Email OTP 登入，在 Magic Link 與 Confirm signup 信件範本放入驗證碼 {{ .Token }}。設定正式寄信 SMTP，供外部玩家收取驗證碼。管理者先在 Authentication 的 Users 建立並確認自己的電子郵件帳號。
3. 複製該管理者的 Auth User UUID，在 SQL Editor 執行 `insert into public.gull_admins(uid) values ('管理者的 UUID');`。封存、刪除與返航都由資料庫驗證此清單。
4. 在 seabird.js 的 config 填入 Project URL 和 publishable key。只有此公開金鑰用於網頁。正式收信測試需在具 HTTPS 的獨立預覽網址進行。兩個測試玩家與一個管理員可用於檢查信件隔離。開發頁右側選「創作者收信匣」登入管理，左側遊戲始終使用模擬資料。
5. 玩家初次交付時以自己的信箱驗證，同一信箱可從其他裝置讀取送信狀態與回信。原有遊戲內容仍依各裝置本機存檔。刪信會清除收信匣內文明文，保留防止重寄、重領的紀錄與玩家可恢復的回信。

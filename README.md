# MapRecords

高齢者を含む幅広い年齢層が使える、超シンプルな地図記録アプリです。

- Googleログインのみで利用開始
- 事前登録済みの所属グループを自動判定
- 現在地のワンタップ保存
- 地図上のエリア描画保存
- 所属グループデータだけを表示

## 1. セットアップ

1. Supabaseプロジェクトを作成し、[supabase/schema.sql](supabase/schema.sql) を実行します。
2. Google Cloudで Google Maps JavaScript API を有効化し、APIキーを作成します。
3. Supabase Authentication で Google プロバイダを有効化します。
4. OAuth Redirect URL にデプロイURLを追加します（例: `https://<username>.github.io/<repo>/`）。
5. [config.example.js](config.example.js) を複製して `config.js` を作成し、値を設定します。

## 2. 事前登録データの投入例

```sql
insert into public.groups(name) values ('みどり会');

insert into public.user_group_members(email, group_id, group_name)
select
  'sample.user@gmail.com',
  id,
  name
from public.groups
where name = 'みどり会';
```

## 3. GitHub Pages 公開

1. このリポジトリを GitHub へ push
2. リポジトリ Settings → Pages で Branch を `main` / `/ (root)` に設定
3. 公開URLで Googleログイン・地図表示を確認

## 4. 補足

- `config.js` は `.gitignore` 済みです。
- ポリゴン保存は GeoJSON 形式で `map_records.polygon_geojson` に保存します。
- `user_group_members.group_name` は画面表示向けです。

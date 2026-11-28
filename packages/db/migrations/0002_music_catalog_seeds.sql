-- Curated Music Catalog Seeds table for fast Assistant Auto-Suggestion (Artists, Composers, Moods)
-- Idempotent migration safe for both fresh installs and `--update`.

CREATE TABLE IF NOT EXISTS music_catalog_seeds (
  id SERIAL PRIMARY KEY,
  kind VARCHAR(24) NOT NULL,
  name VARCHAR(255) NOT NULL,
  search_normalized VARCHAR(255) NOT NULL,
  subtitle VARCHAR(255),
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  popularity INTEGER NOT NULL DEFAULT 50,
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_music_catalog_seeds_kind_norm
  ON music_catalog_seeds (kind, search_normalized);

CREATE INDEX IF NOT EXISTS idx_music_catalog_seeds_search
  ON music_catalog_seeds (search_normalized);

CREATE INDEX IF NOT EXISTS idx_music_catalog_seeds_pop
  ON music_catalog_seeds (kind, popularity DESC);

-- Pre-seeded Vietnamese & International Artists, Composers, and Curated Moods
INSERT INTO music_catalog_seeds (kind, name, search_normalized, subtitle, aliases, popularity, is_custom) VALUES
  -- Ca sĩ Việt Nam (Indie, V-Pop, Ballad, Rap, Trữ tình)
  ('artist', 'Vũ.', 'vu', 'Indie · Ballad Việt', '["thai vu","hoang tu indie"]'::jsonb, 100, FALSE),
  ('artist', 'Hà Anh Tuấn', 'ha anh tuan', 'Acoustic · Pop Ballad', '["hat","see sing share"]'::jsonb, 99, FALSE),
  ('artist', 'Sơn Tùng M-TP', 'son tung m-tp', 'V-Pop · R&B', '["son tung","mtp","m-tp"]'::jsonb, 98, FALSE),
  ('artist', 'Đen Vâu', 'den vau', 'Rap · Hip-Hop Việt', '["den","nguyen duc cuong"]'::jsonb, 97, FALSE),
  ('artist', 'Mỹ Tâm', 'my tam', 'V-Pop · Ballad', '["hoa mi toc nau"]'::jsonb, 96, FALSE),
  ('artist', 'Hoàng Dũng', 'hoang dung', 'Indie Pop · Ballad', '["nang tho"]'::jsonb, 95, FALSE),
  ('artist', 'Phan Mạnh Quỳnh', 'phan manh quynh', 'Ballad · Tự sự', '["pmq"]'::jsonb, 95, FALSE),
  ('artist', 'Ngọt', 'ngot', 'Indie Rock · Pop', '["ngot band","vu dinh trong thang"]'::jsonb, 94, FALSE),
  ('artist', 'Chillies', 'chillies', 'Indie · Alternative Rock', '["chillies band"]'::jsonb, 93, FALSE),
  ('artist', 'Cá Hồi Hoang', 'ca hoi hoang', 'Alternative · Indie Rock', '["chh"]'::jsonb, 91, FALSE),
  ('artist', 'Da LAB', 'da lab', 'Pop · Hip-Hop', '["dalab"]'::jsonb, 90, FALSE),
  ('artist', 'Trung Quân', 'trung quan', 'Pop Ballad', '["trung quan idol","thanh mua"]'::jsonb, 90, FALSE),
  ('artist', 'Bùi Anh Tuấn', 'bui anh tuan', 'Ballad · Acoustic', '["bat"]'::jsonb, 89, FALSE),
  ('artist', 'Thùy Chi', 'thuy chi', 'Acoustic · Ballad', '[]'::jsonb, 89, FALSE),
  ('artist', 'Vũ Cát Tường', 'vu cat tuong', 'Pop · R&B · Ballad', '["vct"]'::jsonb, 88, FALSE),
  ('artist', 'Tiên Tiên', 'tien tien', 'Indie · Soul Pop', '[]'::jsonb, 88, FALSE),
  ('artist', 'Văn Mai Hương', 'van mai huong', 'V-Pop · Ballad', '["vmh"]'::jsonb, 87, FALSE),
  ('artist', 'Noo Phước Thịnh', 'noo phuoc thinh', 'V-Pop · Ballad', '["noo"]'::jsonb, 87, FALSE),
  ('artist', 'Bích Phương', 'bich phuong', 'V-Pop · Dance Pop', '[]'::jsonb, 87, FALSE),
  ('artist', 'Soobin', 'soobin', 'R&B · V-Pop', '["soobin hoang son"]'::jsonb, 88, FALSE),
  ('artist', 'JustaTee', 'justatee', 'R&B · Hip-Hop', '["justa tee"]'::jsonb, 87, FALSE),
  ('artist', 'Binz', 'binz', 'Hip-Hop · Rap Việt', '["xuan dan"]'::jsonb, 86, FALSE),
  ('artist', 'tlinh', 'tlinh', 'R&B · Pop · Rap', '["thao linh"]'::jsonb, 88, FALSE),
  ('artist', 'Wren Evans', 'wren evans', 'Alt-Pop · R&B', '[]'::jsonb, 88, FALSE),
  ('artist', 'HIEUTHUHAI', 'hieuthuhai', 'Hip-Hop · Pop Rap', '["hieu thu hai"]'::jsonb, 89, FALSE),
  ('artist', 'MCK', 'mck', 'Rap · R&B', '["rpt mck","nghiem vu hoang long"]'::jsonb, 87, FALSE),
  ('artist', 'Low G', 'low g', 'Hip-Hop · Rap Việt', '["lowg"]'::jsonb, 86, FALSE),
  ('artist', 'AMEE', 'amee', 'V-Pop · Acoustic Pop', '[]'::jsonb, 86, FALSE),
  ('artist', 'Min', 'min', 'V-Pop · Synth Pop', '[]'::jsonb, 85, FALSE),
  ('artist', 'Hòa Minzy', 'hoa minzy', 'V-Pop · Ballad', '[]'::jsonb, 86, FALSE),
  ('artist', 'Erik', 'erik', 'V-Pop · Ballad', '[]'::jsonb, 84, FALSE),
  ('artist', 'Đức Phúc', 'duc phuc', 'V-Pop · Ballad', '[]'::jsonb, 84, FALSE),
  ('artist', 'Quân A.P', 'quan a.p', 'Ballad Việt', '["quan ap"]'::jsonb, 84, FALSE),
  ('artist', 'Bùi Trường Linh', 'bui truong linh', 'Indie · Ballad', '["buitruonglinh"]'::jsonb, 85, FALSE),
  ('artist', 'Thịnh Suy', 'thinh suy', 'Indie Acoustic', '[]'::jsonb, 85, FALSE),
  ('artist', 'Nguyên Hà', 'nguyen ha', 'Acoustic · Trữ tình', '[]'::jsonb, 84, FALSE),
  ('artist', 'Lê Cát Trọng Lý', 'le cat trong ly', 'Folk · Acoustic', '[]'::jsonb, 85, FALSE),
  ('artist', 'Trang', 'trang', 'Indie · Acoustic', '["nhac cua trang"]'::jsonb, 84, FALSE),
  ('artist', 'Madihu', 'madihu', 'Indie · Lo-fi Pop', '[]'::jsonb, 83, FALSE),
  ('artist', 'Grey D', 'grey d', 'Pop · R&B', '["greyd"]'::jsonb, 85, FALSE),
  ('artist', 'Hoài Lâm', 'hoai lam', 'Ballad · Bolero', '[]'::jsonb, 85, FALSE),
  ('artist', 'Bằng Kiều', 'bang kieu', 'Trữ tình · Ballad', '[]'::jsonb, 86, FALSE),
  ('artist', 'Lệ Quyên', 'le quyen', 'Bolero · Trữ tình', '[]'::jsonb, 85, FALSE),
  ('artist', 'Quang Dũng', 'quang dung', 'Trữ tình · Nhạc Trịnh', '[]'::jsonb, 85, FALSE),
  ('artist', 'Hồng Nhung', 'hong nhung', 'Diva · Nhạc Trịnh', '[]'::jsonb, 84, FALSE),
  ('artist', 'Trần Thu Hà', 'tran thu ha', 'Diva · Jazz · Pop', '["ha tran"]'::jsonb, 84, FALSE),
  ('artist', 'Mỹ Linh', 'my linh', 'Diva · R&B · Soul', '[]'::jsonb, 83, FALSE),
  ('artist', 'Tùng Dương', 'tung duong', 'Contemporary · Trữ tình', '[]'::jsonb, 82, FALSE),
  ('artist', 'Uyên Linh', 'uyen linh', 'Pop · Soul Ballad', '[]'::jsonb, 84, FALSE),

  -- Nhạc sĩ / Tác giả (Việt Nam & Quốc tế)
  ('composer', 'Trịnh Công Sơn', 'trinh cong son', 'Nhạc sĩ · Nhạc Trịnh', '["tcs","nhac trinh"]'::jsonb, 99, FALSE),
  ('composer', 'Phạm Duy', 'pham duy', 'Nhạc sĩ · Tân nhạc Việt', '[]'::jsonb, 92, FALSE),
  ('composer', 'Ngô Thụy Miên', 'ngo thuy mien', 'Nhạc sĩ · Tình khúc bất hủ', '[]'::jsonb, 92, FALSE),
  ('composer', 'Phú Quang', 'phu quang', 'Nhạc sĩ · Nhạc Hà Nội', '[]'::jsonb, 93, FALSE),
  ('composer', 'Đức Huy', 'duc huy', 'Nhạc sĩ · Acoustic Trữ tình', '[]'::jsonb, 90, FALSE),
  ('composer', 'Lam Phương', 'lam phuong', 'Nhạc sĩ · Bolero & Trữ tình', '[]'::jsonb, 91, FALSE),
  ('composer', 'Vũ Thành An', 'vu thanh an', 'Nhạc sĩ · Bài không tên', '[]'::jsonb, 90, FALSE),
  ('composer', 'Từ Công Phụng', 'tu cong phung', 'Nhạc sĩ · Tình khúc', '[]'::jsonb, 88, FALSE),
  ('composer', 'Thanh Tùng', 'thanh tung', 'Nhạc sĩ · Pop Trữ tình', '[]'::jsonb, 89, FALSE),
  ('composer', 'Bảo Chấn', 'bao chan', 'Nhạc sĩ · Pop Ballad', '[]'::jsonb, 86, FALSE),
  ('composer', 'Việt Anh', 'viet anh', 'Nhạc sĩ · Ballad & Giao hưởng', '[]'::jsonb, 87, FALSE),
  ('composer', 'Hứa Kim Tuyền', 'hua kim tuyen', 'Nhạc sĩ · V-Pop hiện đại', '["hkt"]'::jsonb, 88, FALSE),
  ('composer', 'Khắc Hưng', 'khac hung', 'Nhạc sĩ · Producer V-Pop', '[]'::jsonb, 87, FALSE),
  ('composer', 'Tiên Cookie', 'tien cookie', 'Nhạc sĩ · Ballad', '[]'::jsonb, 86, FALSE),
  ('composer', 'Joe Hisaishi', 'joe hisaishi', 'Nhà soạn nhạc · Studio Ghibli Piano', '["ghibli","hisaishi"]'::jsonb, 96, FALSE),
  ('composer', 'Ryuichi Sakamoto', 'ryuichi sakamoto', 'Nhà soạn nhạc · Piano & Ambient', '["sakamoto"]'::jsonb, 93, FALSE),
  ('composer', 'Yiruma', 'yiruma', 'Nhà soạn nhạc · Piano đương đại', '[]'::jsonb, 92, FALSE),
  ('composer', 'Hans Zimmer', 'hans zimmer', 'Nhà soạn nhạc · Soundtrack điện ảnh', '[]'::jsonb, 94, FALSE),
  ('composer', 'Ludovico Einaudi', 'ludovico einaudi', 'Nhà soạn nhạc · Neo-Classical Piano', '["einaudi"]'::jsonb, 91, FALSE),
  ('composer', 'Max Richter', 'max richter', 'Nhà soạn nhạc · Ambient Classical', '[]'::jsonb, 88, FALSE),

  -- Nghệ sĩ Quốc tế (US-UK, J-Pop, K-Pop)
  ('artist', 'Lana Del Rey', 'lana del rey', 'Dream Pop · Indie', '["lana"]'::jsonb, 95, FALSE),
  ('artist', 'Taylor Swift', 'taylor swift', 'Pop · Folk Indie', '["taylor"]'::jsonb, 96, FALSE),
  ('artist', 'The Weeknd', 'the weeknd', 'R&B · Synth Pop', '["weeknd"]'::jsonb, 95, FALSE),
  ('artist', 'Billie Eilish', 'billie eilish', 'Alt-Pop · Indie', '["billie"]'::jsonb, 94, FALSE),
  ('artist', 'Coldplay', 'coldplay', 'Alternative Rock · Pop', '[]'::jsonb, 94, FALSE),
  ('artist', 'Ed Sheeran', 'ed sheeran', 'Acoustic Pop', '[]'::jsonb, 92, FALSE),
  ('artist', 'Adele', 'adele', 'Soul · Pop Ballad', '[]'::jsonb, 93, FALSE),
  ('artist', 'Bruno Mars', 'bruno mars', 'Pop · Funk · R&B', '[]'::jsonb, 93, FALSE),
  ('artist', 'Charlie Puth', 'charlie puth', 'Pop · R&B', '[]'::jsonb, 90, FALSE),
  ('artist', 'Cigarettes After Sex', 'cigarettes after sex', 'Dream Pop · Ambient', '["cas"]'::jsonb, 92, FALSE),
  ('artist', 'Arctic Monkeys', 'arctic monkeys', 'Indie Rock', '[]'::jsonb, 91, FALSE),
  ('artist', 'Keshi', 'keshi', 'Lo-fi R&B · Indie', '[]'::jsonb, 92, FALSE),
  ('artist', 'Joji', 'joji', 'Lo-fi R&B · Alt-Pop', '[]'::jsonb, 91, FALSE),
  ('artist', 'Lauv', 'lauv', 'Indie Pop · Synth Pop', '[]'::jsonb, 89, FALSE),
  ('artist', 'Fujii Kaze', 'fujii kaze', 'J-Pop · R&B · Jazz', '[]'::jsonb, 91, FALSE),
  ('artist', 'YOASOBI', 'yoasobi', 'J-Pop · Electro Pop', '[]'::jsonb, 91, FALSE),
  ('artist', 'Kenshi Yonezu', 'kenshi yonezu', 'J-Pop · Alternative', '[]'::jsonb, 90, FALSE),
  ('artist', 'IU', 'iu', 'K-Pop · Acoustic Ballad', '["lee ji eun"]'::jsonb, 93, FALSE),
  ('artist', 'NewJeans', 'newjeans', 'K-Pop · Y2K R&B', '[]'::jsonb, 91, FALSE),
  ('artist', 'RADWIMPS', 'radwimps', 'J-Rock · Anime OST', '[]'::jsonb, 89, FALSE),

  -- Chủ đề & Mood chọn nhanh
  ('mood', 'Indie Acoustic Đêm mưa', 'indie acoustic dem mua', 'Chủ đề · Chill & Sâu lắng', '["dem mua","acoustic"]'::jsonb, 90, FALSE),
  ('mood', 'Deep Focus Lo-fi', 'deep focus lo-fi', 'Chủ đề · Làm việc tập trung', '["lofi","study","tap trung"]'::jsonb, 89, FALSE),
  ('mood', 'Ballad Việt 2000s', 'ballad viet 2000s', 'Chủ đề · Hoài niệm 8x 9x', '["nhac viet 2000s","8x","9x"]'::jsonb, 88, FALSE),
  ('mood', 'Cà phê sáng cuối tuần', 'ca phe sang cuoi tuan', 'Chủ đề · Nhẹ nhàng & Tươi mới', '["cafe sang","morning"]'::jsonb, 87, FALSE),
  ('mood', 'Chill lái xe ban đêm', 'chill lai xe ban dem', 'Chủ đề · Night Drive', '["night drive","lai xe"]'::jsonb, 87, FALSE),
  ('mood', 'Piano không lời thư giãn', 'piano khong loi thu gian', 'Chủ đề · Instrumental', '["piano","khong loi"]'::jsonb, 86, FALSE),
  ('mood', 'City Pop Nhật Bản', 'city pop nhat ban', 'Chủ đề · Retro 80s Tokyo', '["city pop","japan"]'::jsonb, 85, FALSE)
ON CONFLICT (kind, search_normalized) DO NOTHING;

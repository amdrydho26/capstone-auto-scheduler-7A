from typing import List, Dict, Tuple, Any
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.cluster import AgglomerativeClustering
from sklearn.metrics import silhouette_score


class CourseSemanticClusterer:
    """
    ML Lapis 1: Course Semantic Clustering.
    Mengelompokkan mata kuliah pilihan berdasarkan kesamaan domain topik (nama Indonesia,
    nama Inggris bilingual, dan rumpun peminatan Kurikulum 2025) menggunakan representasi
    TF-IDF N-Gram dan Agglomerative Hierarchical Clustering berbasis cosine distance.
    Menghasilkan Conflict Weight Matrix antar pasangan mata kuliah pilihan.
    """

    def __init__(self):
        self.stop_words = [
            "dan", "pada", "dalam", "berbasis", "lanjut", "pengenalan", "teori", "sistem",
            "and", "based", "for", "of", "the", "system", "systems",
        ]
        self.vectorizer = TfidfVectorizer(
            ngram_range=(1, 2),
            stop_words=self.stop_words,
            lowercase=True,
        )

    @staticmethod
    def _build_course_document(course: Dict[str, Any]) -> str:
        """Gabungkan judul Indonesia, nama Inggris, dan rumpun peminatan sebagai fitur NLP."""
        nama_id = course.get("nama_mk", "")
        nama_en = course.get("nama_inggris", "")
        rumpun = course.get("rumpun", "")
        # Bobot rumpun diulang 2x agar domain resmi kurikulum memperkuat sinyal kemiripan leksikal
        return " ".join(part for part in (nama_id, nama_en, rumpun, rumpun) if part).strip()

    @staticmethod
    def _resolve_cluster_name(cluster_id: int, c_courses: List[Dict[str, Any]]) -> str:
        """Tentukan nama tematik klaster dari mayoritas rumpun peminatan atau kata kunci topik."""
        rumpun_counts: Dict[str, int] = {}
        for c in c_courses:
            r = (c.get("rumpun") or "").strip()
            if r and r not in ("Inti Prodi", "Umum & Keislaman"):
                rumpun_counts[r] = rumpun_counts.get(r, 0) + 1
        if rumpun_counts:
            dominant_rumpun = max(rumpun_counts.items(), key=lambda x: x[1])[0]
            return f"Peminatan {dominant_rumpun}"

        text_all = " ".join(
            f"{c.get('nama_mk', '')} {c.get('nama_inggris', '')}" for c in c_courses
        ).lower()
        if any(w in text_all for w in ["visi", "vision", "citra", "pembelajaran mendalam", "deep learning", "mesin", "intelijen", "iot", "internet of things"]):
            return "Peminatan Artificial Intelligence"
        if any(w in text_all for w in ["jaringan", "network", "siber", "cyber", "keamanan", "security", "telekomunikasi"]):
            return "Peminatan Network, Communication & Security"
        if any(w in text_all for w in ["game", "imersif", "pengalaman pengguna", "user experience", "komponen", "component", "basis data dokumen", "document database"]):
            return "Peminatan Platform-based Development"
        return f"Peminatan Terapan {cluster_id + 1}"

    def fit(self, courses: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], Dict[Tuple[str, str], float], float]:
        """
        Input: list of course dicts (khusus MK pilihan)
        Output:
          - clusters: list cluster peminatan beserta anggota MK
          - conflict_weights: {(kode_mk_a, kode_mk_b): weight_float}
          - silhouette: float evaluasi kualitas ML (berbasis cosine distance)
        """
        elective_courses = [c for c in courses if c.get("tipe") == "pilihan"]
        if len(elective_courses) < 2:
            return [], {}, 0.0

        docs = [self._build_course_document(c) for c in elective_courses]
        kodes = [c["kode_mk"] for c in elective_courses]

        # 1. TF-IDF & Matriks Jarak Kosinus
        tfidf_mat = self.vectorizer.fit_transform(docs)
        sim_mat = cosine_similarity(tfidf_mat)
        dist_mat = np.clip(1.0 - sim_mat, 0.0, 2.0)
        np.fill_diagonal(dist_mat, 0.0)

        # 2. Optimal K via Silhouette Score pada cosine distance terhitung
        max_k = min(len(elective_courses) - 1, 6)
        min_k = 2
        best_score = -1.0
        best_labels = None

        for k in range(min_k, max_k + 1):
            cl = AgglomerativeClustering(n_clusters=k, metric="precomputed", linkage="average")
            labels = cl.fit_predict(dist_mat)
            if 1 < len(set(labels)) < len(elective_courses):
                score = silhouette_score(dist_mat, labels, metric="precomputed")
                if score > best_score:
                    best_score = score
                    best_labels = labels

        if best_labels is None:
            best_labels = np.zeros(len(elective_courses), dtype=int)
            best_score = 0.5

        # 3. Bentuk Grup Klaster
        clusters_dict: Dict[int, List[Dict[str, Any]]] = {}
        for idx, lbl in enumerate(best_labels):
            clusters_dict.setdefault(int(lbl), []).append(elective_courses[idx])

        # 4. Beri Label Nama Tematik Klaster
        named_clusters = []
        for c_id, c_courses in sorted(clusters_dict.items(), key=lambda x: x[0]):
            named_clusters.append({
                "cluster_id": int(c_id),
                "cluster_name": self._resolve_cluster_name(c_id, c_courses),
                "courses": c_courses,
            })

        # 5. Bangun Conflict Weight Matrix
        conflict_weights: Dict[Tuple[str, str], float] = {}
        n = len(elective_courses)
        for i in range(n):
            for j in range(i + 1, n):
                k_a, k_b = kodes[i], kodes[j]
                key = (min(k_a, k_b), max(k_a, k_b))
                base_sim = float(sim_mat[i, j])

                if best_labels[i] == best_labels[j]:
                    weight = max(0.70, min(1.0, base_sim + 0.35))
                else:
                    weight = min(0.30, base_sim)

                conflict_weights[key] = round(weight, 3)

        return named_clusters, conflict_weights, round(float(best_score), 3)

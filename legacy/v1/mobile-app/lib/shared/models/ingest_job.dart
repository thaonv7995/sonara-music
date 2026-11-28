import 'dart:convert';

class IngestionJob {
  IngestionJob({
    required this.id,
    required this.type,
    required this.status,
    required this.createdAt,
    required this.updatedAt,
    this.trackId,
    this.trackTitle,
    this.trackStatus,
    this.errorMessage,
  });

  factory IngestionJob.fromJson(Map<String, dynamic> json) => IngestionJob(
        id: json['id'] as int,
        type: (json['type'] as String?) ?? 'unknown',
        status: (json['status'] as String?) ?? 'unknown',
        trackId: json['trackId'] as int?,
        trackTitle: json['trackTitle'] as String?,
        trackStatus: json['trackStatus'] as String?,
        errorMessage: json['errMsg'] as String?,
        createdAt: DateTime.parse(json['createdAt'] as String),
        updatedAt: DateTime.parse(json['updatedAt'] as String),
      );

  factory IngestionJob.fromJsonString(String body) =>
      IngestionJob.fromJson(json.decode(body) as Map<String, dynamic>);

  final int id;
  final String type;
  final String status;
  final int? trackId;
  final String? trackTitle;
  String? get title => trackTitle;
  final String? trackStatus;
  final String? errorMessage;
  final DateTime createdAt;
  final DateTime updatedAt;
}

class IngestionJobListResponse {
  IngestionJobListResponse({
    required this.items,
    required this.total,
    required this.limit,
    required this.page,
  });

  factory IngestionJobListResponse.fromJson(Map<String, dynamic> json) =>
      IngestionJobListResponse(
        items: (json['items'] as List<dynamic>)
            .map((item) => IngestionJob.fromJson(item as Map<String, dynamic>))
            .toList(),
        total: json['total'] as int? ?? 0,
        limit: json['limit'] as int? ?? 0,
        page: json['page'] as int? ?? 1,
      );

  final List<IngestionJob> items;
  final int total;
  final int limit;
  final int page;
}

class User {
  final int id;
  final String email;
  final String username;
  final String? displayName;
  final String? avatarKey;
  final String role;
  final bool isActive;
  final bool emailVerified;
  final String? lastLoginAt;
  final String createdAt;
  final String updatedAt;

  User({
    required this.id,
    required this.email,
    required this.username,
    this.displayName,
    this.avatarKey,
    required this.role,
    required this.isActive,
    required this.emailVerified,
    this.lastLoginAt,
    required this.createdAt,
    required this.updatedAt,
  });

  factory User.fromJson(Map<String, dynamic> json) {
    return User(
      id: json['id'] as int,
      email: json['email'] as String,
      username: json['username'] as String,
      displayName: json['displayName'] as String?,
      avatarKey: json['avatarKey'] as String?,
      role: json['role'] as String,
      isActive: json['isActive'] as bool? ?? true,
      emailVerified: json['emailVerified'] as bool? ?? false,
      lastLoginAt: json['lastLoginAt'] as String?,
      createdAt: json['createdAt'] as String,
      updatedAt: json['updatedAt'] as String,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'email': email,
      'username': username,
      'displayName': displayName,
      'avatarKey': avatarKey,
      'role': role,
      'isActive': isActive,
      'emailVerified': emailVerified,
      'lastLoginAt': lastLoginAt,
      'createdAt': createdAt,
      'updatedAt': updatedAt,
    };
  }
}

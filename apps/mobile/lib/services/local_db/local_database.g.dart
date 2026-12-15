// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'local_database.dart';

// ignore_for_file: type=lint
class $CacheEntriesTable extends CacheEntries
    with TableInfo<$CacheEntriesTable, CacheEntry> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $CacheEntriesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _envMeta = const VerificationMeta('env');
  @override
  late final GeneratedColumn<String> env = GeneratedColumn<String>(
    'env',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _userIdMeta = const VerificationMeta('userId');
  @override
  late final GeneratedColumn<String> userId = GeneratedColumn<String>(
    'user_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _companyIdMeta = const VerificationMeta(
    'companyId',
  );
  @override
  late final GeneratedColumn<String> companyId = GeneratedColumn<String>(
    'company_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchIdMeta = const VerificationMeta(
    'branchId',
  );
  @override
  late final GeneratedColumn<String> branchId = GeneratedColumn<String>(
    'branch_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _contextGenerationMeta = const VerificationMeta(
    'contextGeneration',
  );
  @override
  late final GeneratedColumn<int> contextGeneration = GeneratedColumn<int>(
    'context_generation',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _resourceMeta = const VerificationMeta(
    'resource',
  );
  @override
  late final GeneratedColumn<String> resource = GeneratedColumn<String>(
    'resource',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadJsonMeta = const VerificationMeta(
    'payloadJson',
  );
  @override
  late final GeneratedColumn<String> payloadJson = GeneratedColumn<String>(
    'payload_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _fetchedAtMeta = const VerificationMeta(
    'fetchedAt',
  );
  @override
  late final GeneratedColumn<DateTime> fetchedAt = GeneratedColumn<DateTime>(
    'fetched_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _expiresAtMeta = const VerificationMeta(
    'expiresAt',
  );
  @override
  late final GeneratedColumn<DateTime> expiresAt = GeneratedColumn<DateTime>(
    'expires_at',
    aliasedName,
    true,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    env,
    userId,
    companyId,
    branchId,
    contextGeneration,
    resource,
    payloadJson,
    fetchedAt,
    expiresAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'cache_entry';
  @override
  VerificationContext validateIntegrity(
    Insertable<CacheEntry> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('env')) {
      context.handle(
        _envMeta,
        env.isAcceptableOrUnknown(data['env']!, _envMeta),
      );
    } else if (isInserting) {
      context.missing(_envMeta);
    }
    if (data.containsKey('user_id')) {
      context.handle(
        _userIdMeta,
        userId.isAcceptableOrUnknown(data['user_id']!, _userIdMeta),
      );
    } else if (isInserting) {
      context.missing(_userIdMeta);
    }
    if (data.containsKey('company_id')) {
      context.handle(
        _companyIdMeta,
        companyId.isAcceptableOrUnknown(data['company_id']!, _companyIdMeta),
      );
    } else if (isInserting) {
      context.missing(_companyIdMeta);
    }
    if (data.containsKey('branch_id')) {
      context.handle(
        _branchIdMeta,
        branchId.isAcceptableOrUnknown(data['branch_id']!, _branchIdMeta),
      );
    } else if (isInserting) {
      context.missing(_branchIdMeta);
    }
    if (data.containsKey('context_generation')) {
      context.handle(
        _contextGenerationMeta,
        contextGeneration.isAcceptableOrUnknown(
          data['context_generation']!,
          _contextGenerationMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_contextGenerationMeta);
    }
    if (data.containsKey('resource')) {
      context.handle(
        _resourceMeta,
        resource.isAcceptableOrUnknown(data['resource']!, _resourceMeta),
      );
    } else if (isInserting) {
      context.missing(_resourceMeta);
    }
    if (data.containsKey('payload_json')) {
      context.handle(
        _payloadJsonMeta,
        payloadJson.isAcceptableOrUnknown(
          data['payload_json']!,
          _payloadJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadJsonMeta);
    }
    if (data.containsKey('fetched_at')) {
      context.handle(
        _fetchedAtMeta,
        fetchedAt.isAcceptableOrUnknown(data['fetched_at']!, _fetchedAtMeta),
      );
    } else if (isInserting) {
      context.missing(_fetchedAtMeta);
    }
    if (data.containsKey('expires_at')) {
      context.handle(
        _expiresAtMeta,
        expiresAt.isAcceptableOrUnknown(data['expires_at']!, _expiresAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  List<Set<GeneratedColumn>> get uniqueKeys => [
    {env, userId, companyId, branchId, resource},
  ];
  @override
  CacheEntry map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return CacheEntry(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      env: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}env'],
      )!,
      userId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_id'],
      )!,
      companyId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}company_id'],
      )!,
      branchId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_id'],
      )!,
      contextGeneration: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}context_generation'],
      )!,
      resource: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}resource'],
      )!,
      payloadJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_json'],
      )!,
      fetchedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}fetched_at'],
      )!,
      expiresAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}expires_at'],
      ),
    );
  }

  @override
  $CacheEntriesTable createAlias(String alias) {
    return $CacheEntriesTable(attachedDatabase, alias);
  }
}

class CacheEntry extends DataClass implements Insertable<CacheEntry> {
  final int id;
  final String env;
  final String userId;
  final String companyId;

  /// A branch ID, or `all` for the reporting context (P04).
  final String branchId;
  final int contextGeneration;
  final String resource;
  final String payloadJson;
  final DateTime fetchedAt;
  final DateTime? expiresAt;
  const CacheEntry({
    required this.id,
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.contextGeneration,
    required this.resource,
    required this.payloadJson,
    required this.fetchedAt,
    this.expiresAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['env'] = Variable<String>(env);
    map['user_id'] = Variable<String>(userId);
    map['company_id'] = Variable<String>(companyId);
    map['branch_id'] = Variable<String>(branchId);
    map['context_generation'] = Variable<int>(contextGeneration);
    map['resource'] = Variable<String>(resource);
    map['payload_json'] = Variable<String>(payloadJson);
    map['fetched_at'] = Variable<DateTime>(fetchedAt);
    if (!nullToAbsent || expiresAt != null) {
      map['expires_at'] = Variable<DateTime>(expiresAt);
    }
    return map;
  }

  CacheEntriesCompanion toCompanion(bool nullToAbsent) {
    return CacheEntriesCompanion(
      id: Value(id),
      env: Value(env),
      userId: Value(userId),
      companyId: Value(companyId),
      branchId: Value(branchId),
      contextGeneration: Value(contextGeneration),
      resource: Value(resource),
      payloadJson: Value(payloadJson),
      fetchedAt: Value(fetchedAt),
      expiresAt: expiresAt == null && nullToAbsent
          ? const Value.absent()
          : Value(expiresAt),
    );
  }

  factory CacheEntry.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return CacheEntry(
      id: serializer.fromJson<int>(json['id']),
      env: serializer.fromJson<String>(json['env']),
      userId: serializer.fromJson<String>(json['userId']),
      companyId: serializer.fromJson<String>(json['companyId']),
      branchId: serializer.fromJson<String>(json['branchId']),
      contextGeneration: serializer.fromJson<int>(json['contextGeneration']),
      resource: serializer.fromJson<String>(json['resource']),
      payloadJson: serializer.fromJson<String>(json['payloadJson']),
      fetchedAt: serializer.fromJson<DateTime>(json['fetchedAt']),
      expiresAt: serializer.fromJson<DateTime?>(json['expiresAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'env': serializer.toJson<String>(env),
      'userId': serializer.toJson<String>(userId),
      'companyId': serializer.toJson<String>(companyId),
      'branchId': serializer.toJson<String>(branchId),
      'contextGeneration': serializer.toJson<int>(contextGeneration),
      'resource': serializer.toJson<String>(resource),
      'payloadJson': serializer.toJson<String>(payloadJson),
      'fetchedAt': serializer.toJson<DateTime>(fetchedAt),
      'expiresAt': serializer.toJson<DateTime?>(expiresAt),
    };
  }

  CacheEntry copyWith({
    int? id,
    String? env,
    String? userId,
    String? companyId,
    String? branchId,
    int? contextGeneration,
    String? resource,
    String? payloadJson,
    DateTime? fetchedAt,
    Value<DateTime?> expiresAt = const Value.absent(),
  }) => CacheEntry(
    id: id ?? this.id,
    env: env ?? this.env,
    userId: userId ?? this.userId,
    companyId: companyId ?? this.companyId,
    branchId: branchId ?? this.branchId,
    contextGeneration: contextGeneration ?? this.contextGeneration,
    resource: resource ?? this.resource,
    payloadJson: payloadJson ?? this.payloadJson,
    fetchedAt: fetchedAt ?? this.fetchedAt,
    expiresAt: expiresAt.present ? expiresAt.value : this.expiresAt,
  );
  CacheEntry copyWithCompanion(CacheEntriesCompanion data) {
    return CacheEntry(
      id: data.id.present ? data.id.value : this.id,
      env: data.env.present ? data.env.value : this.env,
      userId: data.userId.present ? data.userId.value : this.userId,
      companyId: data.companyId.present ? data.companyId.value : this.companyId,
      branchId: data.branchId.present ? data.branchId.value : this.branchId,
      contextGeneration: data.contextGeneration.present
          ? data.contextGeneration.value
          : this.contextGeneration,
      resource: data.resource.present ? data.resource.value : this.resource,
      payloadJson: data.payloadJson.present
          ? data.payloadJson.value
          : this.payloadJson,
      fetchedAt: data.fetchedAt.present ? data.fetchedAt.value : this.fetchedAt,
      expiresAt: data.expiresAt.present ? data.expiresAt.value : this.expiresAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('CacheEntry(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('contextGeneration: $contextGeneration, ')
          ..write('resource: $resource, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('fetchedAt: $fetchedAt, ')
          ..write('expiresAt: $expiresAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    env,
    userId,
    companyId,
    branchId,
    contextGeneration,
    resource,
    payloadJson,
    fetchedAt,
    expiresAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is CacheEntry &&
          other.id == this.id &&
          other.env == this.env &&
          other.userId == this.userId &&
          other.companyId == this.companyId &&
          other.branchId == this.branchId &&
          other.contextGeneration == this.contextGeneration &&
          other.resource == this.resource &&
          other.payloadJson == this.payloadJson &&
          other.fetchedAt == this.fetchedAt &&
          other.expiresAt == this.expiresAt);
}

class CacheEntriesCompanion extends UpdateCompanion<CacheEntry> {
  final Value<int> id;
  final Value<String> env;
  final Value<String> userId;
  final Value<String> companyId;
  final Value<String> branchId;
  final Value<int> contextGeneration;
  final Value<String> resource;
  final Value<String> payloadJson;
  final Value<DateTime> fetchedAt;
  final Value<DateTime?> expiresAt;
  const CacheEntriesCompanion({
    this.id = const Value.absent(),
    this.env = const Value.absent(),
    this.userId = const Value.absent(),
    this.companyId = const Value.absent(),
    this.branchId = const Value.absent(),
    this.contextGeneration = const Value.absent(),
    this.resource = const Value.absent(),
    this.payloadJson = const Value.absent(),
    this.fetchedAt = const Value.absent(),
    this.expiresAt = const Value.absent(),
  });
  CacheEntriesCompanion.insert({
    this.id = const Value.absent(),
    required String env,
    required String userId,
    required String companyId,
    required String branchId,
    required int contextGeneration,
    required String resource,
    required String payloadJson,
    required DateTime fetchedAt,
    this.expiresAt = const Value.absent(),
  }) : env = Value(env),
       userId = Value(userId),
       companyId = Value(companyId),
       branchId = Value(branchId),
       contextGeneration = Value(contextGeneration),
       resource = Value(resource),
       payloadJson = Value(payloadJson),
       fetchedAt = Value(fetchedAt);
  static Insertable<CacheEntry> custom({
    Expression<int>? id,
    Expression<String>? env,
    Expression<String>? userId,
    Expression<String>? companyId,
    Expression<String>? branchId,
    Expression<int>? contextGeneration,
    Expression<String>? resource,
    Expression<String>? payloadJson,
    Expression<DateTime>? fetchedAt,
    Expression<DateTime>? expiresAt,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (env != null) 'env': env,
      if (userId != null) 'user_id': userId,
      if (companyId != null) 'company_id': companyId,
      if (branchId != null) 'branch_id': branchId,
      if (contextGeneration != null) 'context_generation': contextGeneration,
      if (resource != null) 'resource': resource,
      if (payloadJson != null) 'payload_json': payloadJson,
      if (fetchedAt != null) 'fetched_at': fetchedAt,
      if (expiresAt != null) 'expires_at': expiresAt,
    });
  }

  CacheEntriesCompanion copyWith({
    Value<int>? id,
    Value<String>? env,
    Value<String>? userId,
    Value<String>? companyId,
    Value<String>? branchId,
    Value<int>? contextGeneration,
    Value<String>? resource,
    Value<String>? payloadJson,
    Value<DateTime>? fetchedAt,
    Value<DateTime?>? expiresAt,
  }) {
    return CacheEntriesCompanion(
      id: id ?? this.id,
      env: env ?? this.env,
      userId: userId ?? this.userId,
      companyId: companyId ?? this.companyId,
      branchId: branchId ?? this.branchId,
      contextGeneration: contextGeneration ?? this.contextGeneration,
      resource: resource ?? this.resource,
      payloadJson: payloadJson ?? this.payloadJson,
      fetchedAt: fetchedAt ?? this.fetchedAt,
      expiresAt: expiresAt ?? this.expiresAt,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (env.present) {
      map['env'] = Variable<String>(env.value);
    }
    if (userId.present) {
      map['user_id'] = Variable<String>(userId.value);
    }
    if (companyId.present) {
      map['company_id'] = Variable<String>(companyId.value);
    }
    if (branchId.present) {
      map['branch_id'] = Variable<String>(branchId.value);
    }
    if (contextGeneration.present) {
      map['context_generation'] = Variable<int>(contextGeneration.value);
    }
    if (resource.present) {
      map['resource'] = Variable<String>(resource.value);
    }
    if (payloadJson.present) {
      map['payload_json'] = Variable<String>(payloadJson.value);
    }
    if (fetchedAt.present) {
      map['fetched_at'] = Variable<DateTime>(fetchedAt.value);
    }
    if (expiresAt.present) {
      map['expires_at'] = Variable<DateTime>(expiresAt.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('CacheEntriesCompanion(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('contextGeneration: $contextGeneration, ')
          ..write('resource: $resource, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('fetchedAt: $fetchedAt, ')
          ..write('expiresAt: $expiresAt')
          ..write(')'))
        .toString();
  }
}

class $OperationRecordsTable extends OperationRecords
    with TableInfo<$OperationRecordsTable, OperationRecord> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $OperationRecordsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _operationUuidMeta = const VerificationMeta(
    'operationUuid',
  );
  @override
  late final GeneratedColumn<String> operationUuid = GeneratedColumn<String>(
    'operation_uuid',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _kindMeta = const VerificationMeta('kind');
  @override
  late final GeneratedColumn<String> kind = GeneratedColumn<String>(
    'kind',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _contextJsonMeta = const VerificationMeta(
    'contextJson',
  );
  @override
  late final GeneratedColumn<String> contextJson = GeneratedColumn<String>(
    'context_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadJsonMeta = const VerificationMeta(
    'payloadJson',
  );
  @override
  late final GeneratedColumn<String> payloadJson = GeneratedColumn<String>(
    'payload_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadHashMeta = const VerificationMeta(
    'payloadHash',
  );
  @override
  late final GeneratedColumn<String> payloadHash = GeneratedColumn<String>(
    'payload_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _stateMeta = const VerificationMeta('state');
  @override
  late final GeneratedColumn<String> state = GeneratedColumn<String>(
    'state',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _replaySafeMeta = const VerificationMeta(
    'replaySafe',
  );
  @override
  late final GeneratedColumn<bool> replaySafe = GeneratedColumn<bool>(
    'replay_safe',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("replay_safe" IN (0, 1))',
    ),
  );
  static const VerificationMeta _serverRecordIdMeta = const VerificationMeta(
    'serverRecordId',
  );
  @override
  late final GeneratedColumn<String> serverRecordId = GeneratedColumn<String>(
    'server_record_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _lastAttemptAtMeta = const VerificationMeta(
    'lastAttemptAt',
  );
  @override
  late final GeneratedColumn<DateTime> lastAttemptAt =
      GeneratedColumn<DateTime>(
        'last_attempt_at',
        aliasedName,
        true,
        type: DriftSqlType.dateTime,
        requiredDuringInsert: false,
      );
  @override
  List<GeneratedColumn> get $columns => [
    operationUuid,
    kind,
    contextJson,
    payloadJson,
    payloadHash,
    state,
    replaySafe,
    serverRecordId,
    createdAt,
    lastAttemptAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'operation_record';
  @override
  VerificationContext validateIntegrity(
    Insertable<OperationRecord> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('operation_uuid')) {
      context.handle(
        _operationUuidMeta,
        operationUuid.isAcceptableOrUnknown(
          data['operation_uuid']!,
          _operationUuidMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_operationUuidMeta);
    }
    if (data.containsKey('kind')) {
      context.handle(
        _kindMeta,
        kind.isAcceptableOrUnknown(data['kind']!, _kindMeta),
      );
    } else if (isInserting) {
      context.missing(_kindMeta);
    }
    if (data.containsKey('context_json')) {
      context.handle(
        _contextJsonMeta,
        contextJson.isAcceptableOrUnknown(
          data['context_json']!,
          _contextJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_contextJsonMeta);
    }
    if (data.containsKey('payload_json')) {
      context.handle(
        _payloadJsonMeta,
        payloadJson.isAcceptableOrUnknown(
          data['payload_json']!,
          _payloadJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadJsonMeta);
    }
    if (data.containsKey('payload_hash')) {
      context.handle(
        _payloadHashMeta,
        payloadHash.isAcceptableOrUnknown(
          data['payload_hash']!,
          _payloadHashMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadHashMeta);
    }
    if (data.containsKey('state')) {
      context.handle(
        _stateMeta,
        state.isAcceptableOrUnknown(data['state']!, _stateMeta),
      );
    } else if (isInserting) {
      context.missing(_stateMeta);
    }
    if (data.containsKey('replay_safe')) {
      context.handle(
        _replaySafeMeta,
        replaySafe.isAcceptableOrUnknown(data['replay_safe']!, _replaySafeMeta),
      );
    } else if (isInserting) {
      context.missing(_replaySafeMeta);
    }
    if (data.containsKey('server_record_id')) {
      context.handle(
        _serverRecordIdMeta,
        serverRecordId.isAcceptableOrUnknown(
          data['server_record_id']!,
          _serverRecordIdMeta,
        ),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    } else if (isInserting) {
      context.missing(_createdAtMeta);
    }
    if (data.containsKey('last_attempt_at')) {
      context.handle(
        _lastAttemptAtMeta,
        lastAttemptAt.isAcceptableOrUnknown(
          data['last_attempt_at']!,
          _lastAttemptAtMeta,
        ),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {operationUuid};
  @override
  OperationRecord map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return OperationRecord(
      operationUuid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}operation_uuid'],
      )!,
      kind: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}kind'],
      )!,
      contextJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}context_json'],
      )!,
      payloadJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_json'],
      )!,
      payloadHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_hash'],
      )!,
      state: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}state'],
      )!,
      replaySafe: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}replay_safe'],
      )!,
      serverRecordId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}server_record_id'],
      ),
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
      lastAttemptAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}last_attempt_at'],
      ),
    );
  }

  @override
  $OperationRecordsTable createAlias(String alias) {
    return $OperationRecordsTable(attachedDatabase, alias);
  }
}

class OperationRecord extends DataClass implements Insertable<OperationRecord> {
  final String operationUuid;
  final String kind;
  final String contextJson;
  final String payloadJson;
  final String payloadHash;

  /// `pending`, `confirmed`, `unknown` or `refused` (`OperationState`).
  final String state;
  final bool replaySafe;
  final String? serverRecordId;
  final DateTime createdAt;
  final DateTime? lastAttemptAt;
  const OperationRecord({
    required this.operationUuid,
    required this.kind,
    required this.contextJson,
    required this.payloadJson,
    required this.payloadHash,
    required this.state,
    required this.replaySafe,
    this.serverRecordId,
    required this.createdAt,
    this.lastAttemptAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['operation_uuid'] = Variable<String>(operationUuid);
    map['kind'] = Variable<String>(kind);
    map['context_json'] = Variable<String>(contextJson);
    map['payload_json'] = Variable<String>(payloadJson);
    map['payload_hash'] = Variable<String>(payloadHash);
    map['state'] = Variable<String>(state);
    map['replay_safe'] = Variable<bool>(replaySafe);
    if (!nullToAbsent || serverRecordId != null) {
      map['server_record_id'] = Variable<String>(serverRecordId);
    }
    map['created_at'] = Variable<DateTime>(createdAt);
    if (!nullToAbsent || lastAttemptAt != null) {
      map['last_attempt_at'] = Variable<DateTime>(lastAttemptAt);
    }
    return map;
  }

  OperationRecordsCompanion toCompanion(bool nullToAbsent) {
    return OperationRecordsCompanion(
      operationUuid: Value(operationUuid),
      kind: Value(kind),
      contextJson: Value(contextJson),
      payloadJson: Value(payloadJson),
      payloadHash: Value(payloadHash),
      state: Value(state),
      replaySafe: Value(replaySafe),
      serverRecordId: serverRecordId == null && nullToAbsent
          ? const Value.absent()
          : Value(serverRecordId),
      createdAt: Value(createdAt),
      lastAttemptAt: lastAttemptAt == null && nullToAbsent
          ? const Value.absent()
          : Value(lastAttemptAt),
    );
  }

  factory OperationRecord.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return OperationRecord(
      operationUuid: serializer.fromJson<String>(json['operationUuid']),
      kind: serializer.fromJson<String>(json['kind']),
      contextJson: serializer.fromJson<String>(json['contextJson']),
      payloadJson: serializer.fromJson<String>(json['payloadJson']),
      payloadHash: serializer.fromJson<String>(json['payloadHash']),
      state: serializer.fromJson<String>(json['state']),
      replaySafe: serializer.fromJson<bool>(json['replaySafe']),
      serverRecordId: serializer.fromJson<String?>(json['serverRecordId']),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
      lastAttemptAt: serializer.fromJson<DateTime?>(json['lastAttemptAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'operationUuid': serializer.toJson<String>(operationUuid),
      'kind': serializer.toJson<String>(kind),
      'contextJson': serializer.toJson<String>(contextJson),
      'payloadJson': serializer.toJson<String>(payloadJson),
      'payloadHash': serializer.toJson<String>(payloadHash),
      'state': serializer.toJson<String>(state),
      'replaySafe': serializer.toJson<bool>(replaySafe),
      'serverRecordId': serializer.toJson<String?>(serverRecordId),
      'createdAt': serializer.toJson<DateTime>(createdAt),
      'lastAttemptAt': serializer.toJson<DateTime?>(lastAttemptAt),
    };
  }

  OperationRecord copyWith({
    String? operationUuid,
    String? kind,
    String? contextJson,
    String? payloadJson,
    String? payloadHash,
    String? state,
    bool? replaySafe,
    Value<String?> serverRecordId = const Value.absent(),
    DateTime? createdAt,
    Value<DateTime?> lastAttemptAt = const Value.absent(),
  }) => OperationRecord(
    operationUuid: operationUuid ?? this.operationUuid,
    kind: kind ?? this.kind,
    contextJson: contextJson ?? this.contextJson,
    payloadJson: payloadJson ?? this.payloadJson,
    payloadHash: payloadHash ?? this.payloadHash,
    state: state ?? this.state,
    replaySafe: replaySafe ?? this.replaySafe,
    serverRecordId: serverRecordId.present
        ? serverRecordId.value
        : this.serverRecordId,
    createdAt: createdAt ?? this.createdAt,
    lastAttemptAt: lastAttemptAt.present
        ? lastAttemptAt.value
        : this.lastAttemptAt,
  );
  OperationRecord copyWithCompanion(OperationRecordsCompanion data) {
    return OperationRecord(
      operationUuid: data.operationUuid.present
          ? data.operationUuid.value
          : this.operationUuid,
      kind: data.kind.present ? data.kind.value : this.kind,
      contextJson: data.contextJson.present
          ? data.contextJson.value
          : this.contextJson,
      payloadJson: data.payloadJson.present
          ? data.payloadJson.value
          : this.payloadJson,
      payloadHash: data.payloadHash.present
          ? data.payloadHash.value
          : this.payloadHash,
      state: data.state.present ? data.state.value : this.state,
      replaySafe: data.replaySafe.present
          ? data.replaySafe.value
          : this.replaySafe,
      serverRecordId: data.serverRecordId.present
          ? data.serverRecordId.value
          : this.serverRecordId,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
      lastAttemptAt: data.lastAttemptAt.present
          ? data.lastAttemptAt.value
          : this.lastAttemptAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('OperationRecord(')
          ..write('operationUuid: $operationUuid, ')
          ..write('kind: $kind, ')
          ..write('contextJson: $contextJson, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('payloadHash: $payloadHash, ')
          ..write('state: $state, ')
          ..write('replaySafe: $replaySafe, ')
          ..write('serverRecordId: $serverRecordId, ')
          ..write('createdAt: $createdAt, ')
          ..write('lastAttemptAt: $lastAttemptAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    operationUuid,
    kind,
    contextJson,
    payloadJson,
    payloadHash,
    state,
    replaySafe,
    serverRecordId,
    createdAt,
    lastAttemptAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is OperationRecord &&
          other.operationUuid == this.operationUuid &&
          other.kind == this.kind &&
          other.contextJson == this.contextJson &&
          other.payloadJson == this.payloadJson &&
          other.payloadHash == this.payloadHash &&
          other.state == this.state &&
          other.replaySafe == this.replaySafe &&
          other.serverRecordId == this.serverRecordId &&
          other.createdAt == this.createdAt &&
          other.lastAttemptAt == this.lastAttemptAt);
}

class OperationRecordsCompanion extends UpdateCompanion<OperationRecord> {
  final Value<String> operationUuid;
  final Value<String> kind;
  final Value<String> contextJson;
  final Value<String> payloadJson;
  final Value<String> payloadHash;
  final Value<String> state;
  final Value<bool> replaySafe;
  final Value<String?> serverRecordId;
  final Value<DateTime> createdAt;
  final Value<DateTime?> lastAttemptAt;
  final Value<int> rowid;
  const OperationRecordsCompanion({
    this.operationUuid = const Value.absent(),
    this.kind = const Value.absent(),
    this.contextJson = const Value.absent(),
    this.payloadJson = const Value.absent(),
    this.payloadHash = const Value.absent(),
    this.state = const Value.absent(),
    this.replaySafe = const Value.absent(),
    this.serverRecordId = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.lastAttemptAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  OperationRecordsCompanion.insert({
    required String operationUuid,
    required String kind,
    required String contextJson,
    required String payloadJson,
    required String payloadHash,
    required String state,
    required bool replaySafe,
    this.serverRecordId = const Value.absent(),
    required DateTime createdAt,
    this.lastAttemptAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : operationUuid = Value(operationUuid),
       kind = Value(kind),
       contextJson = Value(contextJson),
       payloadJson = Value(payloadJson),
       payloadHash = Value(payloadHash),
       state = Value(state),
       replaySafe = Value(replaySafe),
       createdAt = Value(createdAt);
  static Insertable<OperationRecord> custom({
    Expression<String>? operationUuid,
    Expression<String>? kind,
    Expression<String>? contextJson,
    Expression<String>? payloadJson,
    Expression<String>? payloadHash,
    Expression<String>? state,
    Expression<bool>? replaySafe,
    Expression<String>? serverRecordId,
    Expression<DateTime>? createdAt,
    Expression<DateTime>? lastAttemptAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (operationUuid != null) 'operation_uuid': operationUuid,
      if (kind != null) 'kind': kind,
      if (contextJson != null) 'context_json': contextJson,
      if (payloadJson != null) 'payload_json': payloadJson,
      if (payloadHash != null) 'payload_hash': payloadHash,
      if (state != null) 'state': state,
      if (replaySafe != null) 'replay_safe': replaySafe,
      if (serverRecordId != null) 'server_record_id': serverRecordId,
      if (createdAt != null) 'created_at': createdAt,
      if (lastAttemptAt != null) 'last_attempt_at': lastAttemptAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  OperationRecordsCompanion copyWith({
    Value<String>? operationUuid,
    Value<String>? kind,
    Value<String>? contextJson,
    Value<String>? payloadJson,
    Value<String>? payloadHash,
    Value<String>? state,
    Value<bool>? replaySafe,
    Value<String?>? serverRecordId,
    Value<DateTime>? createdAt,
    Value<DateTime?>? lastAttemptAt,
    Value<int>? rowid,
  }) {
    return OperationRecordsCompanion(
      operationUuid: operationUuid ?? this.operationUuid,
      kind: kind ?? this.kind,
      contextJson: contextJson ?? this.contextJson,
      payloadJson: payloadJson ?? this.payloadJson,
      payloadHash: payloadHash ?? this.payloadHash,
      state: state ?? this.state,
      replaySafe: replaySafe ?? this.replaySafe,
      serverRecordId: serverRecordId ?? this.serverRecordId,
      createdAt: createdAt ?? this.createdAt,
      lastAttemptAt: lastAttemptAt ?? this.lastAttemptAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (operationUuid.present) {
      map['operation_uuid'] = Variable<String>(operationUuid.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>(kind.value);
    }
    if (contextJson.present) {
      map['context_json'] = Variable<String>(contextJson.value);
    }
    if (payloadJson.present) {
      map['payload_json'] = Variable<String>(payloadJson.value);
    }
    if (payloadHash.present) {
      map['payload_hash'] = Variable<String>(payloadHash.value);
    }
    if (state.present) {
      map['state'] = Variable<String>(state.value);
    }
    if (replaySafe.present) {
      map['replay_safe'] = Variable<bool>(replaySafe.value);
    }
    if (serverRecordId.present) {
      map['server_record_id'] = Variable<String>(serverRecordId.value);
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (lastAttemptAt.present) {
      map['last_attempt_at'] = Variable<DateTime>(lastAttemptAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('OperationRecordsCompanion(')
          ..write('operationUuid: $operationUuid, ')
          ..write('kind: $kind, ')
          ..write('contextJson: $contextJson, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('payloadHash: $payloadHash, ')
          ..write('state: $state, ')
          ..write('replaySafe: $replaySafe, ')
          ..write('serverRecordId: $serverRecordId, ')
          ..write('createdAt: $createdAt, ')
          ..write('lastAttemptAt: $lastAttemptAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PreparedSnapshotsTable extends PreparedSnapshots
    with TableInfo<$PreparedSnapshotsTable, PreparedSnapshot> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PreparedSnapshotsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _envMeta = const VerificationMeta('env');
  @override
  late final GeneratedColumn<String> env = GeneratedColumn<String>(
    'env',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _userIdMeta = const VerificationMeta('userId');
  @override
  late final GeneratedColumn<String> userId = GeneratedColumn<String>(
    'user_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _companyIdMeta = const VerificationMeta(
    'companyId',
  );
  @override
  late final GeneratedColumn<String> companyId = GeneratedColumn<String>(
    'company_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchIdMeta = const VerificationMeta(
    'branchId',
  );
  @override
  late final GeneratedColumn<String> branchId = GeneratedColumn<String>(
    'branch_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _revisionMeta = const VerificationMeta(
    'revision',
  );
  @override
  late final GeneratedColumn<int> revision = GeneratedColumn<int>(
    'revision',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _leaseExpiresAtMeta = const VerificationMeta(
    'leaseExpiresAt',
  );
  @override
  late final GeneratedColumn<DateTime> leaseExpiresAt =
      GeneratedColumn<DateTime>(
        'lease_expires_at',
        aliasedName,
        false,
        type: DriftSqlType.dateTime,
        requiredDuringInsert: true,
      );
  static const VerificationMeta _snapshotJsonMeta = const VerificationMeta(
    'snapshotJson',
  );
  @override
  late final GeneratedColumn<String> snapshotJson = GeneratedColumn<String>(
    'snapshot_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    env,
    userId,
    companyId,
    branchId,
    revision,
    leaseExpiresAt,
    snapshotJson,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'prepared_snapshot';
  @override
  VerificationContext validateIntegrity(
    Insertable<PreparedSnapshot> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('env')) {
      context.handle(
        _envMeta,
        env.isAcceptableOrUnknown(data['env']!, _envMeta),
      );
    } else if (isInserting) {
      context.missing(_envMeta);
    }
    if (data.containsKey('user_id')) {
      context.handle(
        _userIdMeta,
        userId.isAcceptableOrUnknown(data['user_id']!, _userIdMeta),
      );
    } else if (isInserting) {
      context.missing(_userIdMeta);
    }
    if (data.containsKey('company_id')) {
      context.handle(
        _companyIdMeta,
        companyId.isAcceptableOrUnknown(data['company_id']!, _companyIdMeta),
      );
    } else if (isInserting) {
      context.missing(_companyIdMeta);
    }
    if (data.containsKey('branch_id')) {
      context.handle(
        _branchIdMeta,
        branchId.isAcceptableOrUnknown(data['branch_id']!, _branchIdMeta),
      );
    } else if (isInserting) {
      context.missing(_branchIdMeta);
    }
    if (data.containsKey('revision')) {
      context.handle(
        _revisionMeta,
        revision.isAcceptableOrUnknown(data['revision']!, _revisionMeta),
      );
    } else if (isInserting) {
      context.missing(_revisionMeta);
    }
    if (data.containsKey('lease_expires_at')) {
      context.handle(
        _leaseExpiresAtMeta,
        leaseExpiresAt.isAcceptableOrUnknown(
          data['lease_expires_at']!,
          _leaseExpiresAtMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_leaseExpiresAtMeta);
    }
    if (data.containsKey('snapshot_json')) {
      context.handle(
        _snapshotJsonMeta,
        snapshotJson.isAcceptableOrUnknown(
          data['snapshot_json']!,
          _snapshotJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_snapshotJsonMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  List<Set<GeneratedColumn>> get uniqueKeys => [
    {env, userId, companyId, branchId},
  ];
  @override
  PreparedSnapshot map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return PreparedSnapshot(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      env: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}env'],
      )!,
      userId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_id'],
      )!,
      companyId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}company_id'],
      )!,
      branchId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_id'],
      )!,
      revision: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}revision'],
      )!,
      leaseExpiresAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}lease_expires_at'],
      )!,
      snapshotJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}snapshot_json'],
      )!,
    );
  }

  @override
  $PreparedSnapshotsTable createAlias(String alias) {
    return $PreparedSnapshotsTable(attachedDatabase, alias);
  }
}

class PreparedSnapshot extends DataClass
    implements Insertable<PreparedSnapshot> {
  final int id;
  final String env;
  final String userId;
  final String companyId;

  /// A concrete branch ID: "All branches" is never prepared (P04).
  final String branchId;

  /// 1 for the first preparation of this context, then one more each time.
  final int revision;
  final DateTime leaseExpiresAt;
  final String snapshotJson;
  const PreparedSnapshot({
    required this.id,
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.revision,
    required this.leaseExpiresAt,
    required this.snapshotJson,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['env'] = Variable<String>(env);
    map['user_id'] = Variable<String>(userId);
    map['company_id'] = Variable<String>(companyId);
    map['branch_id'] = Variable<String>(branchId);
    map['revision'] = Variable<int>(revision);
    map['lease_expires_at'] = Variable<DateTime>(leaseExpiresAt);
    map['snapshot_json'] = Variable<String>(snapshotJson);
    return map;
  }

  PreparedSnapshotsCompanion toCompanion(bool nullToAbsent) {
    return PreparedSnapshotsCompanion(
      id: Value(id),
      env: Value(env),
      userId: Value(userId),
      companyId: Value(companyId),
      branchId: Value(branchId),
      revision: Value(revision),
      leaseExpiresAt: Value(leaseExpiresAt),
      snapshotJson: Value(snapshotJson),
    );
  }

  factory PreparedSnapshot.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return PreparedSnapshot(
      id: serializer.fromJson<int>(json['id']),
      env: serializer.fromJson<String>(json['env']),
      userId: serializer.fromJson<String>(json['userId']),
      companyId: serializer.fromJson<String>(json['companyId']),
      branchId: serializer.fromJson<String>(json['branchId']),
      revision: serializer.fromJson<int>(json['revision']),
      leaseExpiresAt: serializer.fromJson<DateTime>(json['leaseExpiresAt']),
      snapshotJson: serializer.fromJson<String>(json['snapshotJson']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'env': serializer.toJson<String>(env),
      'userId': serializer.toJson<String>(userId),
      'companyId': serializer.toJson<String>(companyId),
      'branchId': serializer.toJson<String>(branchId),
      'revision': serializer.toJson<int>(revision),
      'leaseExpiresAt': serializer.toJson<DateTime>(leaseExpiresAt),
      'snapshotJson': serializer.toJson<String>(snapshotJson),
    };
  }

  PreparedSnapshot copyWith({
    int? id,
    String? env,
    String? userId,
    String? companyId,
    String? branchId,
    int? revision,
    DateTime? leaseExpiresAt,
    String? snapshotJson,
  }) => PreparedSnapshot(
    id: id ?? this.id,
    env: env ?? this.env,
    userId: userId ?? this.userId,
    companyId: companyId ?? this.companyId,
    branchId: branchId ?? this.branchId,
    revision: revision ?? this.revision,
    leaseExpiresAt: leaseExpiresAt ?? this.leaseExpiresAt,
    snapshotJson: snapshotJson ?? this.snapshotJson,
  );
  PreparedSnapshot copyWithCompanion(PreparedSnapshotsCompanion data) {
    return PreparedSnapshot(
      id: data.id.present ? data.id.value : this.id,
      env: data.env.present ? data.env.value : this.env,
      userId: data.userId.present ? data.userId.value : this.userId,
      companyId: data.companyId.present ? data.companyId.value : this.companyId,
      branchId: data.branchId.present ? data.branchId.value : this.branchId,
      revision: data.revision.present ? data.revision.value : this.revision,
      leaseExpiresAt: data.leaseExpiresAt.present
          ? data.leaseExpiresAt.value
          : this.leaseExpiresAt,
      snapshotJson: data.snapshotJson.present
          ? data.snapshotJson.value
          : this.snapshotJson,
    );
  }

  @override
  String toString() {
    return (StringBuffer('PreparedSnapshot(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('revision: $revision, ')
          ..write('leaseExpiresAt: $leaseExpiresAt, ')
          ..write('snapshotJson: $snapshotJson')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    env,
    userId,
    companyId,
    branchId,
    revision,
    leaseExpiresAt,
    snapshotJson,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is PreparedSnapshot &&
          other.id == this.id &&
          other.env == this.env &&
          other.userId == this.userId &&
          other.companyId == this.companyId &&
          other.branchId == this.branchId &&
          other.revision == this.revision &&
          other.leaseExpiresAt == this.leaseExpiresAt &&
          other.snapshotJson == this.snapshotJson);
}

class PreparedSnapshotsCompanion extends UpdateCompanion<PreparedSnapshot> {
  final Value<int> id;
  final Value<String> env;
  final Value<String> userId;
  final Value<String> companyId;
  final Value<String> branchId;
  final Value<int> revision;
  final Value<DateTime> leaseExpiresAt;
  final Value<String> snapshotJson;
  const PreparedSnapshotsCompanion({
    this.id = const Value.absent(),
    this.env = const Value.absent(),
    this.userId = const Value.absent(),
    this.companyId = const Value.absent(),
    this.branchId = const Value.absent(),
    this.revision = const Value.absent(),
    this.leaseExpiresAt = const Value.absent(),
    this.snapshotJson = const Value.absent(),
  });
  PreparedSnapshotsCompanion.insert({
    this.id = const Value.absent(),
    required String env,
    required String userId,
    required String companyId,
    required String branchId,
    required int revision,
    required DateTime leaseExpiresAt,
    required String snapshotJson,
  }) : env = Value(env),
       userId = Value(userId),
       companyId = Value(companyId),
       branchId = Value(branchId),
       revision = Value(revision),
       leaseExpiresAt = Value(leaseExpiresAt),
       snapshotJson = Value(snapshotJson);
  static Insertable<PreparedSnapshot> custom({
    Expression<int>? id,
    Expression<String>? env,
    Expression<String>? userId,
    Expression<String>? companyId,
    Expression<String>? branchId,
    Expression<int>? revision,
    Expression<DateTime>? leaseExpiresAt,
    Expression<String>? snapshotJson,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (env != null) 'env': env,
      if (userId != null) 'user_id': userId,
      if (companyId != null) 'company_id': companyId,
      if (branchId != null) 'branch_id': branchId,
      if (revision != null) 'revision': revision,
      if (leaseExpiresAt != null) 'lease_expires_at': leaseExpiresAt,
      if (snapshotJson != null) 'snapshot_json': snapshotJson,
    });
  }

  PreparedSnapshotsCompanion copyWith({
    Value<int>? id,
    Value<String>? env,
    Value<String>? userId,
    Value<String>? companyId,
    Value<String>? branchId,
    Value<int>? revision,
    Value<DateTime>? leaseExpiresAt,
    Value<String>? snapshotJson,
  }) {
    return PreparedSnapshotsCompanion(
      id: id ?? this.id,
      env: env ?? this.env,
      userId: userId ?? this.userId,
      companyId: companyId ?? this.companyId,
      branchId: branchId ?? this.branchId,
      revision: revision ?? this.revision,
      leaseExpiresAt: leaseExpiresAt ?? this.leaseExpiresAt,
      snapshotJson: snapshotJson ?? this.snapshotJson,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (env.present) {
      map['env'] = Variable<String>(env.value);
    }
    if (userId.present) {
      map['user_id'] = Variable<String>(userId.value);
    }
    if (companyId.present) {
      map['company_id'] = Variable<String>(companyId.value);
    }
    if (branchId.present) {
      map['branch_id'] = Variable<String>(branchId.value);
    }
    if (revision.present) {
      map['revision'] = Variable<int>(revision.value);
    }
    if (leaseExpiresAt.present) {
      map['lease_expires_at'] = Variable<DateTime>(leaseExpiresAt.value);
    }
    if (snapshotJson.present) {
      map['snapshot_json'] = Variable<String>(snapshotJson.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PreparedSnapshotsCompanion(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('revision: $revision, ')
          ..write('leaseExpiresAt: $leaseExpiresAt, ')
          ..write('snapshotJson: $snapshotJson')
          ..write(')'))
        .toString();
  }
}

class $OfflineDraftsTable extends OfflineDrafts
    with TableInfo<$OfflineDraftsTable, OfflineDraft> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $OfflineDraftsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _envMeta = const VerificationMeta('env');
  @override
  late final GeneratedColumn<String> env = GeneratedColumn<String>(
    'env',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _userIdMeta = const VerificationMeta('userId');
  @override
  late final GeneratedColumn<String> userId = GeneratedColumn<String>(
    'user_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _companyIdMeta = const VerificationMeta(
    'companyId',
  );
  @override
  late final GeneratedColumn<String> companyId = GeneratedColumn<String>(
    'company_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchIdMeta = const VerificationMeta(
    'branchId',
  );
  @override
  late final GeneratedColumn<String> branchId = GeneratedColumn<String>(
    'branch_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _offReferenceMeta = const VerificationMeta(
    'offReference',
  );
  @override
  late final GeneratedColumn<String> offReference = GeneratedColumn<String>(
    'off_reference',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _operationUuidMeta = const VerificationMeta(
    'operationUuid',
  );
  @override
  late final GeneratedColumn<String> operationUuid = GeneratedColumn<String>(
    'operation_uuid',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _capturedAtDeviceMeta = const VerificationMeta(
    'capturedAtDevice',
  );
  @override
  late final GeneratedColumn<int> capturedAtDevice = GeneratedColumn<int>(
    'captured_at_device',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadJsonMeta = const VerificationMeta(
    'payloadJson',
  );
  @override
  late final GeneratedColumn<String> payloadJson = GeneratedColumn<String>(
    'payload_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadHashMeta = const VerificationMeta(
    'payloadHash',
  );
  @override
  late final GeneratedColumn<String> payloadHash = GeneratedColumn<String>(
    'payload_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
    'status',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _serverRecordIdMeta = const VerificationMeta(
    'serverRecordId',
  );
  @override
  late final GeneratedColumn<String> serverRecordId = GeneratedColumn<String>(
    'server_record_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _serverSerialMeta = const VerificationMeta(
    'serverSerial',
  );
  @override
  late final GeneratedColumn<String> serverSerial = GeneratedColumn<String>(
    'server_serial',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _previousServerSerialMeta =
      const VerificationMeta('previousServerSerial');
  @override
  late final GeneratedColumn<String> previousServerSerial =
      GeneratedColumn<String>(
        'previous_server_serial',
        aliasedName,
        true,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
      );
  static const VerificationMeta _lastErrorMeta = const VerificationMeta(
    'lastError',
  );
  @override
  late final GeneratedColumn<String> lastError = GeneratedColumn<String>(
    'last_error',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    env,
    userId,
    companyId,
    branchId,
    offReference,
    operationUuid,
    capturedAtDevice,
    payloadJson,
    payloadHash,
    status,
    serverRecordId,
    serverSerial,
    previousServerSerial,
    lastError,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'offline_draft';
  @override
  VerificationContext validateIntegrity(
    Insertable<OfflineDraft> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('env')) {
      context.handle(
        _envMeta,
        env.isAcceptableOrUnknown(data['env']!, _envMeta),
      );
    } else if (isInserting) {
      context.missing(_envMeta);
    }
    if (data.containsKey('user_id')) {
      context.handle(
        _userIdMeta,
        userId.isAcceptableOrUnknown(data['user_id']!, _userIdMeta),
      );
    } else if (isInserting) {
      context.missing(_userIdMeta);
    }
    if (data.containsKey('company_id')) {
      context.handle(
        _companyIdMeta,
        companyId.isAcceptableOrUnknown(data['company_id']!, _companyIdMeta),
      );
    } else if (isInserting) {
      context.missing(_companyIdMeta);
    }
    if (data.containsKey('branch_id')) {
      context.handle(
        _branchIdMeta,
        branchId.isAcceptableOrUnknown(data['branch_id']!, _branchIdMeta),
      );
    } else if (isInserting) {
      context.missing(_branchIdMeta);
    }
    if (data.containsKey('off_reference')) {
      context.handle(
        _offReferenceMeta,
        offReference.isAcceptableOrUnknown(
          data['off_reference']!,
          _offReferenceMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_offReferenceMeta);
    }
    if (data.containsKey('operation_uuid')) {
      context.handle(
        _operationUuidMeta,
        operationUuid.isAcceptableOrUnknown(
          data['operation_uuid']!,
          _operationUuidMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_operationUuidMeta);
    }
    if (data.containsKey('captured_at_device')) {
      context.handle(
        _capturedAtDeviceMeta,
        capturedAtDevice.isAcceptableOrUnknown(
          data['captured_at_device']!,
          _capturedAtDeviceMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_capturedAtDeviceMeta);
    }
    if (data.containsKey('payload_json')) {
      context.handle(
        _payloadJsonMeta,
        payloadJson.isAcceptableOrUnknown(
          data['payload_json']!,
          _payloadJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadJsonMeta);
    }
    if (data.containsKey('payload_hash')) {
      context.handle(
        _payloadHashMeta,
        payloadHash.isAcceptableOrUnknown(
          data['payload_hash']!,
          _payloadHashMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadHashMeta);
    }
    if (data.containsKey('status')) {
      context.handle(
        _statusMeta,
        status.isAcceptableOrUnknown(data['status']!, _statusMeta),
      );
    } else if (isInserting) {
      context.missing(_statusMeta);
    }
    if (data.containsKey('server_record_id')) {
      context.handle(
        _serverRecordIdMeta,
        serverRecordId.isAcceptableOrUnknown(
          data['server_record_id']!,
          _serverRecordIdMeta,
        ),
      );
    }
    if (data.containsKey('server_serial')) {
      context.handle(
        _serverSerialMeta,
        serverSerial.isAcceptableOrUnknown(
          data['server_serial']!,
          _serverSerialMeta,
        ),
      );
    }
    if (data.containsKey('previous_server_serial')) {
      context.handle(
        _previousServerSerialMeta,
        previousServerSerial.isAcceptableOrUnknown(
          data['previous_server_serial']!,
          _previousServerSerialMeta,
        ),
      );
    }
    if (data.containsKey('last_error')) {
      context.handle(
        _lastErrorMeta,
        lastError.isAcceptableOrUnknown(data['last_error']!, _lastErrorMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  OfflineDraft map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return OfflineDraft(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      env: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}env'],
      )!,
      userId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_id'],
      )!,
      companyId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}company_id'],
      )!,
      branchId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_id'],
      )!,
      offReference: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}off_reference'],
      )!,
      operationUuid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}operation_uuid'],
      )!,
      capturedAtDevice: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}captured_at_device'],
      )!,
      payloadJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_json'],
      )!,
      payloadHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_hash'],
      )!,
      status: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}status'],
      )!,
      serverRecordId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}server_record_id'],
      ),
      serverSerial: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}server_serial'],
      ),
      previousServerSerial: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}previous_server_serial'],
      ),
      lastError: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}last_error'],
      ),
    );
  }

  @override
  $OfflineDraftsTable createAlias(String alias) {
    return $OfflineDraftsTable(attachedDatabase, alias);
  }
}

class OfflineDraft extends DataClass implements Insertable<OfflineDraft> {
  final int id;
  final String env;
  final String userId;
  final String companyId;
  final String branchId;
  final String offReference;
  final String operationUuid;

  /// The device's canonical UTC instant, in epoch milliseconds (drift's
  /// date column keeps whole seconds; the OFF reference and the sync's
  /// `createdAt` need the milliseconds). Provenance only (P06).
  final int capturedAtDevice;
  final String payloadJson;
  final String payloadHash;

  /// `captured`, `pending`, `syncing`, `synced`, `failed`, `unconfirmed`,
  /// `discarded` or, since RON-344, `issued` (an official invoice issued and
  /// printed on this phone with a reserved number: locked, never edited,
  /// removed or sent as a draft; its `offline_issued_invoice` row holds the
  /// facts and the sync).
  final String status;
  final String? serverRecordId;
  final String? serverSerial;
  final String? previousServerSerial;
  final String? lastError;
  const OfflineDraft({
    required this.id,
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.offReference,
    required this.operationUuid,
    required this.capturedAtDevice,
    required this.payloadJson,
    required this.payloadHash,
    required this.status,
    this.serverRecordId,
    this.serverSerial,
    this.previousServerSerial,
    this.lastError,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['env'] = Variable<String>(env);
    map['user_id'] = Variable<String>(userId);
    map['company_id'] = Variable<String>(companyId);
    map['branch_id'] = Variable<String>(branchId);
    map['off_reference'] = Variable<String>(offReference);
    map['operation_uuid'] = Variable<String>(operationUuid);
    map['captured_at_device'] = Variable<int>(capturedAtDevice);
    map['payload_json'] = Variable<String>(payloadJson);
    map['payload_hash'] = Variable<String>(payloadHash);
    map['status'] = Variable<String>(status);
    if (!nullToAbsent || serverRecordId != null) {
      map['server_record_id'] = Variable<String>(serverRecordId);
    }
    if (!nullToAbsent || serverSerial != null) {
      map['server_serial'] = Variable<String>(serverSerial);
    }
    if (!nullToAbsent || previousServerSerial != null) {
      map['previous_server_serial'] = Variable<String>(previousServerSerial);
    }
    if (!nullToAbsent || lastError != null) {
      map['last_error'] = Variable<String>(lastError);
    }
    return map;
  }

  OfflineDraftsCompanion toCompanion(bool nullToAbsent) {
    return OfflineDraftsCompanion(
      id: Value(id),
      env: Value(env),
      userId: Value(userId),
      companyId: Value(companyId),
      branchId: Value(branchId),
      offReference: Value(offReference),
      operationUuid: Value(operationUuid),
      capturedAtDevice: Value(capturedAtDevice),
      payloadJson: Value(payloadJson),
      payloadHash: Value(payloadHash),
      status: Value(status),
      serverRecordId: serverRecordId == null && nullToAbsent
          ? const Value.absent()
          : Value(serverRecordId),
      serverSerial: serverSerial == null && nullToAbsent
          ? const Value.absent()
          : Value(serverSerial),
      previousServerSerial: previousServerSerial == null && nullToAbsent
          ? const Value.absent()
          : Value(previousServerSerial),
      lastError: lastError == null && nullToAbsent
          ? const Value.absent()
          : Value(lastError),
    );
  }

  factory OfflineDraft.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return OfflineDraft(
      id: serializer.fromJson<int>(json['id']),
      env: serializer.fromJson<String>(json['env']),
      userId: serializer.fromJson<String>(json['userId']),
      companyId: serializer.fromJson<String>(json['companyId']),
      branchId: serializer.fromJson<String>(json['branchId']),
      offReference: serializer.fromJson<String>(json['offReference']),
      operationUuid: serializer.fromJson<String>(json['operationUuid']),
      capturedAtDevice: serializer.fromJson<int>(json['capturedAtDevice']),
      payloadJson: serializer.fromJson<String>(json['payloadJson']),
      payloadHash: serializer.fromJson<String>(json['payloadHash']),
      status: serializer.fromJson<String>(json['status']),
      serverRecordId: serializer.fromJson<String?>(json['serverRecordId']),
      serverSerial: serializer.fromJson<String?>(json['serverSerial']),
      previousServerSerial: serializer.fromJson<String?>(
        json['previousServerSerial'],
      ),
      lastError: serializer.fromJson<String?>(json['lastError']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'env': serializer.toJson<String>(env),
      'userId': serializer.toJson<String>(userId),
      'companyId': serializer.toJson<String>(companyId),
      'branchId': serializer.toJson<String>(branchId),
      'offReference': serializer.toJson<String>(offReference),
      'operationUuid': serializer.toJson<String>(operationUuid),
      'capturedAtDevice': serializer.toJson<int>(capturedAtDevice),
      'payloadJson': serializer.toJson<String>(payloadJson),
      'payloadHash': serializer.toJson<String>(payloadHash),
      'status': serializer.toJson<String>(status),
      'serverRecordId': serializer.toJson<String?>(serverRecordId),
      'serverSerial': serializer.toJson<String?>(serverSerial),
      'previousServerSerial': serializer.toJson<String?>(previousServerSerial),
      'lastError': serializer.toJson<String?>(lastError),
    };
  }

  OfflineDraft copyWith({
    int? id,
    String? env,
    String? userId,
    String? companyId,
    String? branchId,
    String? offReference,
    String? operationUuid,
    int? capturedAtDevice,
    String? payloadJson,
    String? payloadHash,
    String? status,
    Value<String?> serverRecordId = const Value.absent(),
    Value<String?> serverSerial = const Value.absent(),
    Value<String?> previousServerSerial = const Value.absent(),
    Value<String?> lastError = const Value.absent(),
  }) => OfflineDraft(
    id: id ?? this.id,
    env: env ?? this.env,
    userId: userId ?? this.userId,
    companyId: companyId ?? this.companyId,
    branchId: branchId ?? this.branchId,
    offReference: offReference ?? this.offReference,
    operationUuid: operationUuid ?? this.operationUuid,
    capturedAtDevice: capturedAtDevice ?? this.capturedAtDevice,
    payloadJson: payloadJson ?? this.payloadJson,
    payloadHash: payloadHash ?? this.payloadHash,
    status: status ?? this.status,
    serverRecordId: serverRecordId.present
        ? serverRecordId.value
        : this.serverRecordId,
    serverSerial: serverSerial.present ? serverSerial.value : this.serverSerial,
    previousServerSerial: previousServerSerial.present
        ? previousServerSerial.value
        : this.previousServerSerial,
    lastError: lastError.present ? lastError.value : this.lastError,
  );
  OfflineDraft copyWithCompanion(OfflineDraftsCompanion data) {
    return OfflineDraft(
      id: data.id.present ? data.id.value : this.id,
      env: data.env.present ? data.env.value : this.env,
      userId: data.userId.present ? data.userId.value : this.userId,
      companyId: data.companyId.present ? data.companyId.value : this.companyId,
      branchId: data.branchId.present ? data.branchId.value : this.branchId,
      offReference: data.offReference.present
          ? data.offReference.value
          : this.offReference,
      operationUuid: data.operationUuid.present
          ? data.operationUuid.value
          : this.operationUuid,
      capturedAtDevice: data.capturedAtDevice.present
          ? data.capturedAtDevice.value
          : this.capturedAtDevice,
      payloadJson: data.payloadJson.present
          ? data.payloadJson.value
          : this.payloadJson,
      payloadHash: data.payloadHash.present
          ? data.payloadHash.value
          : this.payloadHash,
      status: data.status.present ? data.status.value : this.status,
      serverRecordId: data.serverRecordId.present
          ? data.serverRecordId.value
          : this.serverRecordId,
      serverSerial: data.serverSerial.present
          ? data.serverSerial.value
          : this.serverSerial,
      previousServerSerial: data.previousServerSerial.present
          ? data.previousServerSerial.value
          : this.previousServerSerial,
      lastError: data.lastError.present ? data.lastError.value : this.lastError,
    );
  }

  @override
  String toString() {
    return (StringBuffer('OfflineDraft(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('offReference: $offReference, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('capturedAtDevice: $capturedAtDevice, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('payloadHash: $payloadHash, ')
          ..write('status: $status, ')
          ..write('serverRecordId: $serverRecordId, ')
          ..write('serverSerial: $serverSerial, ')
          ..write('previousServerSerial: $previousServerSerial, ')
          ..write('lastError: $lastError')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    env,
    userId,
    companyId,
    branchId,
    offReference,
    operationUuid,
    capturedAtDevice,
    payloadJson,
    payloadHash,
    status,
    serverRecordId,
    serverSerial,
    previousServerSerial,
    lastError,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is OfflineDraft &&
          other.id == this.id &&
          other.env == this.env &&
          other.userId == this.userId &&
          other.companyId == this.companyId &&
          other.branchId == this.branchId &&
          other.offReference == this.offReference &&
          other.operationUuid == this.operationUuid &&
          other.capturedAtDevice == this.capturedAtDevice &&
          other.payloadJson == this.payloadJson &&
          other.payloadHash == this.payloadHash &&
          other.status == this.status &&
          other.serverRecordId == this.serverRecordId &&
          other.serverSerial == this.serverSerial &&
          other.previousServerSerial == this.previousServerSerial &&
          other.lastError == this.lastError);
}

class OfflineDraftsCompanion extends UpdateCompanion<OfflineDraft> {
  final Value<int> id;
  final Value<String> env;
  final Value<String> userId;
  final Value<String> companyId;
  final Value<String> branchId;
  final Value<String> offReference;
  final Value<String> operationUuid;
  final Value<int> capturedAtDevice;
  final Value<String> payloadJson;
  final Value<String> payloadHash;
  final Value<String> status;
  final Value<String?> serverRecordId;
  final Value<String?> serverSerial;
  final Value<String?> previousServerSerial;
  final Value<String?> lastError;
  const OfflineDraftsCompanion({
    this.id = const Value.absent(),
    this.env = const Value.absent(),
    this.userId = const Value.absent(),
    this.companyId = const Value.absent(),
    this.branchId = const Value.absent(),
    this.offReference = const Value.absent(),
    this.operationUuid = const Value.absent(),
    this.capturedAtDevice = const Value.absent(),
    this.payloadJson = const Value.absent(),
    this.payloadHash = const Value.absent(),
    this.status = const Value.absent(),
    this.serverRecordId = const Value.absent(),
    this.serverSerial = const Value.absent(),
    this.previousServerSerial = const Value.absent(),
    this.lastError = const Value.absent(),
  });
  OfflineDraftsCompanion.insert({
    this.id = const Value.absent(),
    required String env,
    required String userId,
    required String companyId,
    required String branchId,
    required String offReference,
    required String operationUuid,
    required int capturedAtDevice,
    required String payloadJson,
    required String payloadHash,
    required String status,
    this.serverRecordId = const Value.absent(),
    this.serverSerial = const Value.absent(),
    this.previousServerSerial = const Value.absent(),
    this.lastError = const Value.absent(),
  }) : env = Value(env),
       userId = Value(userId),
       companyId = Value(companyId),
       branchId = Value(branchId),
       offReference = Value(offReference),
       operationUuid = Value(operationUuid),
       capturedAtDevice = Value(capturedAtDevice),
       payloadJson = Value(payloadJson),
       payloadHash = Value(payloadHash),
       status = Value(status);
  static Insertable<OfflineDraft> custom({
    Expression<int>? id,
    Expression<String>? env,
    Expression<String>? userId,
    Expression<String>? companyId,
    Expression<String>? branchId,
    Expression<String>? offReference,
    Expression<String>? operationUuid,
    Expression<int>? capturedAtDevice,
    Expression<String>? payloadJson,
    Expression<String>? payloadHash,
    Expression<String>? status,
    Expression<String>? serverRecordId,
    Expression<String>? serverSerial,
    Expression<String>? previousServerSerial,
    Expression<String>? lastError,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (env != null) 'env': env,
      if (userId != null) 'user_id': userId,
      if (companyId != null) 'company_id': companyId,
      if (branchId != null) 'branch_id': branchId,
      if (offReference != null) 'off_reference': offReference,
      if (operationUuid != null) 'operation_uuid': operationUuid,
      if (capturedAtDevice != null) 'captured_at_device': capturedAtDevice,
      if (payloadJson != null) 'payload_json': payloadJson,
      if (payloadHash != null) 'payload_hash': payloadHash,
      if (status != null) 'status': status,
      if (serverRecordId != null) 'server_record_id': serverRecordId,
      if (serverSerial != null) 'server_serial': serverSerial,
      if (previousServerSerial != null)
        'previous_server_serial': previousServerSerial,
      if (lastError != null) 'last_error': lastError,
    });
  }

  OfflineDraftsCompanion copyWith({
    Value<int>? id,
    Value<String>? env,
    Value<String>? userId,
    Value<String>? companyId,
    Value<String>? branchId,
    Value<String>? offReference,
    Value<String>? operationUuid,
    Value<int>? capturedAtDevice,
    Value<String>? payloadJson,
    Value<String>? payloadHash,
    Value<String>? status,
    Value<String?>? serverRecordId,
    Value<String?>? serverSerial,
    Value<String?>? previousServerSerial,
    Value<String?>? lastError,
  }) {
    return OfflineDraftsCompanion(
      id: id ?? this.id,
      env: env ?? this.env,
      userId: userId ?? this.userId,
      companyId: companyId ?? this.companyId,
      branchId: branchId ?? this.branchId,
      offReference: offReference ?? this.offReference,
      operationUuid: operationUuid ?? this.operationUuid,
      capturedAtDevice: capturedAtDevice ?? this.capturedAtDevice,
      payloadJson: payloadJson ?? this.payloadJson,
      payloadHash: payloadHash ?? this.payloadHash,
      status: status ?? this.status,
      serverRecordId: serverRecordId ?? this.serverRecordId,
      serverSerial: serverSerial ?? this.serverSerial,
      previousServerSerial: previousServerSerial ?? this.previousServerSerial,
      lastError: lastError ?? this.lastError,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (env.present) {
      map['env'] = Variable<String>(env.value);
    }
    if (userId.present) {
      map['user_id'] = Variable<String>(userId.value);
    }
    if (companyId.present) {
      map['company_id'] = Variable<String>(companyId.value);
    }
    if (branchId.present) {
      map['branch_id'] = Variable<String>(branchId.value);
    }
    if (offReference.present) {
      map['off_reference'] = Variable<String>(offReference.value);
    }
    if (operationUuid.present) {
      map['operation_uuid'] = Variable<String>(operationUuid.value);
    }
    if (capturedAtDevice.present) {
      map['captured_at_device'] = Variable<int>(capturedAtDevice.value);
    }
    if (payloadJson.present) {
      map['payload_json'] = Variable<String>(payloadJson.value);
    }
    if (payloadHash.present) {
      map['payload_hash'] = Variable<String>(payloadHash.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (serverRecordId.present) {
      map['server_record_id'] = Variable<String>(serverRecordId.value);
    }
    if (serverSerial.present) {
      map['server_serial'] = Variable<String>(serverSerial.value);
    }
    if (previousServerSerial.present) {
      map['previous_server_serial'] = Variable<String>(
        previousServerSerial.value,
      );
    }
    if (lastError.present) {
      map['last_error'] = Variable<String>(lastError.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('OfflineDraftsCompanion(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('offReference: $offReference, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('capturedAtDevice: $capturedAtDevice, ')
          ..write('payloadJson: $payloadJson, ')
          ..write('payloadHash: $payloadHash, ')
          ..write('status: $status, ')
          ..write('serverRecordId: $serverRecordId, ')
          ..write('serverSerial: $serverSerial, ')
          ..write('previousServerSerial: $previousServerSerial, ')
          ..write('lastError: $lastError')
          ..write(')'))
        .toString();
  }
}

class $OfflineDraftEventsTable extends OfflineDraftEvents
    with TableInfo<$OfflineDraftEventsTable, OfflineDraftEvent> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $OfflineDraftEventsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _envMeta = const VerificationMeta('env');
  @override
  late final GeneratedColumn<String> env = GeneratedColumn<String>(
    'env',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _userIdMeta = const VerificationMeta('userId');
  @override
  late final GeneratedColumn<String> userId = GeneratedColumn<String>(
    'user_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _companyIdMeta = const VerificationMeta(
    'companyId',
  );
  @override
  late final GeneratedColumn<String> companyId = GeneratedColumn<String>(
    'company_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchIdMeta = const VerificationMeta(
    'branchId',
  );
  @override
  late final GeneratedColumn<String> branchId = GeneratedColumn<String>(
    'branch_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _eventUuidMeta = const VerificationMeta(
    'eventUuid',
  );
  @override
  late final GeneratedColumn<String> eventUuid = GeneratedColumn<String>(
    'event_uuid',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _operationUuidMeta = const VerificationMeta(
    'operationUuid',
  );
  @override
  late final GeneratedColumn<String> operationUuid = GeneratedColumn<String>(
    'operation_uuid',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _offReferenceMeta = const VerificationMeta(
    'offReference',
  );
  @override
  late final GeneratedColumn<String> offReference = GeneratedColumn<String>(
    'off_reference',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _eventMeta = const VerificationMeta('event');
  @override
  late final GeneratedColumn<String> event = GeneratedColumn<String>(
    'event',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _occurredAtDeviceMeta = const VerificationMeta(
    'occurredAtDevice',
  );
  @override
  late final GeneratedColumn<int> occurredAtDevice = GeneratedColumn<int>(
    'occurred_at_device',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deliveredAtMeta = const VerificationMeta(
    'deliveredAt',
  );
  @override
  late final GeneratedColumn<int> deliveredAt = GeneratedColumn<int>(
    'delivered_at',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    env,
    userId,
    companyId,
    branchId,
    eventUuid,
    operationUuid,
    offReference,
    event,
    occurredAtDevice,
    deliveredAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'offline_draft_event';
  @override
  VerificationContext validateIntegrity(
    Insertable<OfflineDraftEvent> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('env')) {
      context.handle(
        _envMeta,
        env.isAcceptableOrUnknown(data['env']!, _envMeta),
      );
    } else if (isInserting) {
      context.missing(_envMeta);
    }
    if (data.containsKey('user_id')) {
      context.handle(
        _userIdMeta,
        userId.isAcceptableOrUnknown(data['user_id']!, _userIdMeta),
      );
    } else if (isInserting) {
      context.missing(_userIdMeta);
    }
    if (data.containsKey('company_id')) {
      context.handle(
        _companyIdMeta,
        companyId.isAcceptableOrUnknown(data['company_id']!, _companyIdMeta),
      );
    } else if (isInserting) {
      context.missing(_companyIdMeta);
    }
    if (data.containsKey('branch_id')) {
      context.handle(
        _branchIdMeta,
        branchId.isAcceptableOrUnknown(data['branch_id']!, _branchIdMeta),
      );
    } else if (isInserting) {
      context.missing(_branchIdMeta);
    }
    if (data.containsKey('event_uuid')) {
      context.handle(
        _eventUuidMeta,
        eventUuid.isAcceptableOrUnknown(data['event_uuid']!, _eventUuidMeta),
      );
    } else if (isInserting) {
      context.missing(_eventUuidMeta);
    }
    if (data.containsKey('operation_uuid')) {
      context.handle(
        _operationUuidMeta,
        operationUuid.isAcceptableOrUnknown(
          data['operation_uuid']!,
          _operationUuidMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_operationUuidMeta);
    }
    if (data.containsKey('off_reference')) {
      context.handle(
        _offReferenceMeta,
        offReference.isAcceptableOrUnknown(
          data['off_reference']!,
          _offReferenceMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_offReferenceMeta);
    }
    if (data.containsKey('event')) {
      context.handle(
        _eventMeta,
        event.isAcceptableOrUnknown(data['event']!, _eventMeta),
      );
    } else if (isInserting) {
      context.missing(_eventMeta);
    }
    if (data.containsKey('occurred_at_device')) {
      context.handle(
        _occurredAtDeviceMeta,
        occurredAtDevice.isAcceptableOrUnknown(
          data['occurred_at_device']!,
          _occurredAtDeviceMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_occurredAtDeviceMeta);
    }
    if (data.containsKey('delivered_at')) {
      context.handle(
        _deliveredAtMeta,
        deliveredAt.isAcceptableOrUnknown(
          data['delivered_at']!,
          _deliveredAtMeta,
        ),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  OfflineDraftEvent map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return OfflineDraftEvent(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      env: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}env'],
      )!,
      userId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_id'],
      )!,
      companyId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}company_id'],
      )!,
      branchId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_id'],
      )!,
      eventUuid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}event_uuid'],
      )!,
      operationUuid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}operation_uuid'],
      )!,
      offReference: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}off_reference'],
      )!,
      event: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}event'],
      )!,
      occurredAtDevice: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}occurred_at_device'],
      )!,
      deliveredAt: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}delivered_at'],
      ),
    );
  }

  @override
  $OfflineDraftEventsTable createAlias(String alias) {
    return $OfflineDraftEventsTable(attachedDatabase, alias);
  }
}

class OfflineDraftEvent extends DataClass
    implements Insertable<OfflineDraftEvent> {
  final int id;
  final String env;
  final String userId;
  final String companyId;

  /// The concrete branch the draft was captured for.
  final String branchId;
  final String eventUuid;
  final String operationUuid;
  final String offReference;

  /// `created`, `edited`, `printed` or `removed`.
  final String event;

  /// The device's UTC instant in epoch milliseconds (provenance, P06).
  final int occurredAtDevice;

  /// Device UTC epoch milliseconds of the server's confirmation; null while
  /// it waits.
  final int? deliveredAt;
  const OfflineDraftEvent({
    required this.id,
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.eventUuid,
    required this.operationUuid,
    required this.offReference,
    required this.event,
    required this.occurredAtDevice,
    this.deliveredAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['env'] = Variable<String>(env);
    map['user_id'] = Variable<String>(userId);
    map['company_id'] = Variable<String>(companyId);
    map['branch_id'] = Variable<String>(branchId);
    map['event_uuid'] = Variable<String>(eventUuid);
    map['operation_uuid'] = Variable<String>(operationUuid);
    map['off_reference'] = Variable<String>(offReference);
    map['event'] = Variable<String>(event);
    map['occurred_at_device'] = Variable<int>(occurredAtDevice);
    if (!nullToAbsent || deliveredAt != null) {
      map['delivered_at'] = Variable<int>(deliveredAt);
    }
    return map;
  }

  OfflineDraftEventsCompanion toCompanion(bool nullToAbsent) {
    return OfflineDraftEventsCompanion(
      id: Value(id),
      env: Value(env),
      userId: Value(userId),
      companyId: Value(companyId),
      branchId: Value(branchId),
      eventUuid: Value(eventUuid),
      operationUuid: Value(operationUuid),
      offReference: Value(offReference),
      event: Value(event),
      occurredAtDevice: Value(occurredAtDevice),
      deliveredAt: deliveredAt == null && nullToAbsent
          ? const Value.absent()
          : Value(deliveredAt),
    );
  }

  factory OfflineDraftEvent.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return OfflineDraftEvent(
      id: serializer.fromJson<int>(json['id']),
      env: serializer.fromJson<String>(json['env']),
      userId: serializer.fromJson<String>(json['userId']),
      companyId: serializer.fromJson<String>(json['companyId']),
      branchId: serializer.fromJson<String>(json['branchId']),
      eventUuid: serializer.fromJson<String>(json['eventUuid']),
      operationUuid: serializer.fromJson<String>(json['operationUuid']),
      offReference: serializer.fromJson<String>(json['offReference']),
      event: serializer.fromJson<String>(json['event']),
      occurredAtDevice: serializer.fromJson<int>(json['occurredAtDevice']),
      deliveredAt: serializer.fromJson<int?>(json['deliveredAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'env': serializer.toJson<String>(env),
      'userId': serializer.toJson<String>(userId),
      'companyId': serializer.toJson<String>(companyId),
      'branchId': serializer.toJson<String>(branchId),
      'eventUuid': serializer.toJson<String>(eventUuid),
      'operationUuid': serializer.toJson<String>(operationUuid),
      'offReference': serializer.toJson<String>(offReference),
      'event': serializer.toJson<String>(event),
      'occurredAtDevice': serializer.toJson<int>(occurredAtDevice),
      'deliveredAt': serializer.toJson<int?>(deliveredAt),
    };
  }

  OfflineDraftEvent copyWith({
    int? id,
    String? env,
    String? userId,
    String? companyId,
    String? branchId,
    String? eventUuid,
    String? operationUuid,
    String? offReference,
    String? event,
    int? occurredAtDevice,
    Value<int?> deliveredAt = const Value.absent(),
  }) => OfflineDraftEvent(
    id: id ?? this.id,
    env: env ?? this.env,
    userId: userId ?? this.userId,
    companyId: companyId ?? this.companyId,
    branchId: branchId ?? this.branchId,
    eventUuid: eventUuid ?? this.eventUuid,
    operationUuid: operationUuid ?? this.operationUuid,
    offReference: offReference ?? this.offReference,
    event: event ?? this.event,
    occurredAtDevice: occurredAtDevice ?? this.occurredAtDevice,
    deliveredAt: deliveredAt.present ? deliveredAt.value : this.deliveredAt,
  );
  OfflineDraftEvent copyWithCompanion(OfflineDraftEventsCompanion data) {
    return OfflineDraftEvent(
      id: data.id.present ? data.id.value : this.id,
      env: data.env.present ? data.env.value : this.env,
      userId: data.userId.present ? data.userId.value : this.userId,
      companyId: data.companyId.present ? data.companyId.value : this.companyId,
      branchId: data.branchId.present ? data.branchId.value : this.branchId,
      eventUuid: data.eventUuid.present ? data.eventUuid.value : this.eventUuid,
      operationUuid: data.operationUuid.present
          ? data.operationUuid.value
          : this.operationUuid,
      offReference: data.offReference.present
          ? data.offReference.value
          : this.offReference,
      event: data.event.present ? data.event.value : this.event,
      occurredAtDevice: data.occurredAtDevice.present
          ? data.occurredAtDevice.value
          : this.occurredAtDevice,
      deliveredAt: data.deliveredAt.present
          ? data.deliveredAt.value
          : this.deliveredAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('OfflineDraftEvent(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('eventUuid: $eventUuid, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('offReference: $offReference, ')
          ..write('event: $event, ')
          ..write('occurredAtDevice: $occurredAtDevice, ')
          ..write('deliveredAt: $deliveredAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    env,
    userId,
    companyId,
    branchId,
    eventUuid,
    operationUuid,
    offReference,
    event,
    occurredAtDevice,
    deliveredAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is OfflineDraftEvent &&
          other.id == this.id &&
          other.env == this.env &&
          other.userId == this.userId &&
          other.companyId == this.companyId &&
          other.branchId == this.branchId &&
          other.eventUuid == this.eventUuid &&
          other.operationUuid == this.operationUuid &&
          other.offReference == this.offReference &&
          other.event == this.event &&
          other.occurredAtDevice == this.occurredAtDevice &&
          other.deliveredAt == this.deliveredAt);
}

class OfflineDraftEventsCompanion extends UpdateCompanion<OfflineDraftEvent> {
  final Value<int> id;
  final Value<String> env;
  final Value<String> userId;
  final Value<String> companyId;
  final Value<String> branchId;
  final Value<String> eventUuid;
  final Value<String> operationUuid;
  final Value<String> offReference;
  final Value<String> event;
  final Value<int> occurredAtDevice;
  final Value<int?> deliveredAt;
  const OfflineDraftEventsCompanion({
    this.id = const Value.absent(),
    this.env = const Value.absent(),
    this.userId = const Value.absent(),
    this.companyId = const Value.absent(),
    this.branchId = const Value.absent(),
    this.eventUuid = const Value.absent(),
    this.operationUuid = const Value.absent(),
    this.offReference = const Value.absent(),
    this.event = const Value.absent(),
    this.occurredAtDevice = const Value.absent(),
    this.deliveredAt = const Value.absent(),
  });
  OfflineDraftEventsCompanion.insert({
    this.id = const Value.absent(),
    required String env,
    required String userId,
    required String companyId,
    required String branchId,
    required String eventUuid,
    required String operationUuid,
    required String offReference,
    required String event,
    required int occurredAtDevice,
    this.deliveredAt = const Value.absent(),
  }) : env = Value(env),
       userId = Value(userId),
       companyId = Value(companyId),
       branchId = Value(branchId),
       eventUuid = Value(eventUuid),
       operationUuid = Value(operationUuid),
       offReference = Value(offReference),
       event = Value(event),
       occurredAtDevice = Value(occurredAtDevice);
  static Insertable<OfflineDraftEvent> custom({
    Expression<int>? id,
    Expression<String>? env,
    Expression<String>? userId,
    Expression<String>? companyId,
    Expression<String>? branchId,
    Expression<String>? eventUuid,
    Expression<String>? operationUuid,
    Expression<String>? offReference,
    Expression<String>? event,
    Expression<int>? occurredAtDevice,
    Expression<int>? deliveredAt,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (env != null) 'env': env,
      if (userId != null) 'user_id': userId,
      if (companyId != null) 'company_id': companyId,
      if (branchId != null) 'branch_id': branchId,
      if (eventUuid != null) 'event_uuid': eventUuid,
      if (operationUuid != null) 'operation_uuid': operationUuid,
      if (offReference != null) 'off_reference': offReference,
      if (event != null) 'event': event,
      if (occurredAtDevice != null) 'occurred_at_device': occurredAtDevice,
      if (deliveredAt != null) 'delivered_at': deliveredAt,
    });
  }

  OfflineDraftEventsCompanion copyWith({
    Value<int>? id,
    Value<String>? env,
    Value<String>? userId,
    Value<String>? companyId,
    Value<String>? branchId,
    Value<String>? eventUuid,
    Value<String>? operationUuid,
    Value<String>? offReference,
    Value<String>? event,
    Value<int>? occurredAtDevice,
    Value<int?>? deliveredAt,
  }) {
    return OfflineDraftEventsCompanion(
      id: id ?? this.id,
      env: env ?? this.env,
      userId: userId ?? this.userId,
      companyId: companyId ?? this.companyId,
      branchId: branchId ?? this.branchId,
      eventUuid: eventUuid ?? this.eventUuid,
      operationUuid: operationUuid ?? this.operationUuid,
      offReference: offReference ?? this.offReference,
      event: event ?? this.event,
      occurredAtDevice: occurredAtDevice ?? this.occurredAtDevice,
      deliveredAt: deliveredAt ?? this.deliveredAt,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (env.present) {
      map['env'] = Variable<String>(env.value);
    }
    if (userId.present) {
      map['user_id'] = Variable<String>(userId.value);
    }
    if (companyId.present) {
      map['company_id'] = Variable<String>(companyId.value);
    }
    if (branchId.present) {
      map['branch_id'] = Variable<String>(branchId.value);
    }
    if (eventUuid.present) {
      map['event_uuid'] = Variable<String>(eventUuid.value);
    }
    if (operationUuid.present) {
      map['operation_uuid'] = Variable<String>(operationUuid.value);
    }
    if (offReference.present) {
      map['off_reference'] = Variable<String>(offReference.value);
    }
    if (event.present) {
      map['event'] = Variable<String>(event.value);
    }
    if (occurredAtDevice.present) {
      map['occurred_at_device'] = Variable<int>(occurredAtDevice.value);
    }
    if (deliveredAt.present) {
      map['delivered_at'] = Variable<int>(deliveredAt.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('OfflineDraftEventsCompanion(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('eventUuid: $eventUuid, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('offReference: $offReference, ')
          ..write('event: $event, ')
          ..write('occurredAtDevice: $occurredAtDevice, ')
          ..write('deliveredAt: $deliveredAt')
          ..write(')'))
        .toString();
  }
}

class $OfflineNumbersTable extends OfflineNumbers
    with TableInfo<$OfflineNumbersTable, OfflineNumber> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $OfflineNumbersTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _envMeta = const VerificationMeta('env');
  @override
  late final GeneratedColumn<String> env = GeneratedColumn<String>(
    'env',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _userIdMeta = const VerificationMeta('userId');
  @override
  late final GeneratedColumn<String> userId = GeneratedColumn<String>(
    'user_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _companyIdMeta = const VerificationMeta(
    'companyId',
  );
  @override
  late final GeneratedColumn<String> companyId = GeneratedColumn<String>(
    'company_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchIdMeta = const VerificationMeta(
    'branchId',
  );
  @override
  late final GeneratedColumn<String> branchId = GeneratedColumn<String>(
    'branch_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _deviceIdMeta = const VerificationMeta(
    'deviceId',
  );
  @override
  late final GeneratedColumn<String> deviceId = GeneratedColumn<String>(
    'device_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _documentTypeMeta = const VerificationMeta(
    'documentType',
  );
  @override
  late final GeneratedColumn<String> documentType = GeneratedColumn<String>(
    'document_type',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _blockIdMeta = const VerificationMeta(
    'blockId',
  );
  @override
  late final GeneratedColumn<int> blockId = GeneratedColumn<int>(
    'block_id',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchCodeMeta = const VerificationMeta(
    'branchCode',
  );
  @override
  late final GeneratedColumn<String> branchCode = GeneratedColumn<String>(
    'branch_code',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _seriesCodeMeta = const VerificationMeta(
    'seriesCode',
  );
  @override
  late final GeneratedColumn<String> seriesCode = GeneratedColumn<String>(
    'series_code',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _seriesNumberMeta = const VerificationMeta(
    'seriesNumber',
  );
  @override
  late final GeneratedColumn<int> seriesNumber = GeneratedColumn<int>(
    'series_number',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _invoiceNoMeta = const VerificationMeta(
    'invoiceNo',
  );
  @override
  late final GeneratedColumn<String> invoiceNo = GeneratedColumn<String>(
    'invoice_no',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
    'status',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _operationUuidMeta = const VerificationMeta(
    'operationUuid',
  );
  @override
  late final GeneratedColumn<String> operationUuid = GeneratedColumn<String>(
    'operation_uuid',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _takenAtMeta = const VerificationMeta(
    'takenAt',
  );
  @override
  late final GeneratedColumn<int> takenAt = GeneratedColumn<int>(
    'taken_at',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    env,
    userId,
    companyId,
    branchId,
    deviceId,
    documentType,
    blockId,
    branchCode,
    seriesCode,
    seriesNumber,
    invoiceNo,
    status,
    operationUuid,
    takenAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'offline_number';
  @override
  VerificationContext validateIntegrity(
    Insertable<OfflineNumber> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('env')) {
      context.handle(
        _envMeta,
        env.isAcceptableOrUnknown(data['env']!, _envMeta),
      );
    } else if (isInserting) {
      context.missing(_envMeta);
    }
    if (data.containsKey('user_id')) {
      context.handle(
        _userIdMeta,
        userId.isAcceptableOrUnknown(data['user_id']!, _userIdMeta),
      );
    } else if (isInserting) {
      context.missing(_userIdMeta);
    }
    if (data.containsKey('company_id')) {
      context.handle(
        _companyIdMeta,
        companyId.isAcceptableOrUnknown(data['company_id']!, _companyIdMeta),
      );
    } else if (isInserting) {
      context.missing(_companyIdMeta);
    }
    if (data.containsKey('branch_id')) {
      context.handle(
        _branchIdMeta,
        branchId.isAcceptableOrUnknown(data['branch_id']!, _branchIdMeta),
      );
    } else if (isInserting) {
      context.missing(_branchIdMeta);
    }
    if (data.containsKey('device_id')) {
      context.handle(
        _deviceIdMeta,
        deviceId.isAcceptableOrUnknown(data['device_id']!, _deviceIdMeta),
      );
    } else if (isInserting) {
      context.missing(_deviceIdMeta);
    }
    if (data.containsKey('document_type')) {
      context.handle(
        _documentTypeMeta,
        documentType.isAcceptableOrUnknown(
          data['document_type']!,
          _documentTypeMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_documentTypeMeta);
    }
    if (data.containsKey('block_id')) {
      context.handle(
        _blockIdMeta,
        blockId.isAcceptableOrUnknown(data['block_id']!, _blockIdMeta),
      );
    } else if (isInserting) {
      context.missing(_blockIdMeta);
    }
    if (data.containsKey('branch_code')) {
      context.handle(
        _branchCodeMeta,
        branchCode.isAcceptableOrUnknown(data['branch_code']!, _branchCodeMeta),
      );
    } else if (isInserting) {
      context.missing(_branchCodeMeta);
    }
    if (data.containsKey('series_code')) {
      context.handle(
        _seriesCodeMeta,
        seriesCode.isAcceptableOrUnknown(data['series_code']!, _seriesCodeMeta),
      );
    } else if (isInserting) {
      context.missing(_seriesCodeMeta);
    }
    if (data.containsKey('series_number')) {
      context.handle(
        _seriesNumberMeta,
        seriesNumber.isAcceptableOrUnknown(
          data['series_number']!,
          _seriesNumberMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_seriesNumberMeta);
    }
    if (data.containsKey('invoice_no')) {
      context.handle(
        _invoiceNoMeta,
        invoiceNo.isAcceptableOrUnknown(data['invoice_no']!, _invoiceNoMeta),
      );
    } else if (isInserting) {
      context.missing(_invoiceNoMeta);
    }
    if (data.containsKey('status')) {
      context.handle(
        _statusMeta,
        status.isAcceptableOrUnknown(data['status']!, _statusMeta),
      );
    } else if (isInserting) {
      context.missing(_statusMeta);
    }
    if (data.containsKey('operation_uuid')) {
      context.handle(
        _operationUuidMeta,
        operationUuid.isAcceptableOrUnknown(
          data['operation_uuid']!,
          _operationUuidMeta,
        ),
      );
    }
    if (data.containsKey('taken_at')) {
      context.handle(
        _takenAtMeta,
        takenAt.isAcceptableOrUnknown(data['taken_at']!, _takenAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  List<Set<GeneratedColumn>> get uniqueKeys => [
    {env, userId, companyId, blockId, seriesNumber},
  ];
  @override
  OfflineNumber map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return OfflineNumber(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      env: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}env'],
      )!,
      userId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_id'],
      )!,
      companyId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}company_id'],
      )!,
      branchId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_id'],
      )!,
      deviceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}device_id'],
      )!,
      documentType: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}document_type'],
      )!,
      blockId: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}block_id'],
      )!,
      branchCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_code'],
      )!,
      seriesCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}series_code'],
      )!,
      seriesNumber: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}series_number'],
      )!,
      invoiceNo: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}invoice_no'],
      )!,
      status: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}status'],
      )!,
      operationUuid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}operation_uuid'],
      ),
      takenAt: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}taken_at'],
      ),
    );
  }

  @override
  $OfflineNumbersTable createAlias(String alias) {
    return $OfflineNumbersTable(attachedDatabase, alias);
  }
}

class OfflineNumber extends DataClass implements Insertable<OfflineNumber> {
  final int id;
  final String env;
  final String userId;
  final String companyId;

  /// The concrete branch the block was reserved for (never `all`).
  final String branchId;

  /// This install's device ID, which the server bound the block to.
  final String deviceId;
  final String documentType;

  /// The server's block ID.
  final int blockId;
  final String branchCode;
  final String seriesCode;
  final int seriesNumber;

  /// The number exactly as it prints (prefix and leading zeros kept, P05).
  final String invoiceNo;

  /// `available`, `taken` or `used`.
  final String status;

  /// The offline operation that took the number; null until then.
  final String? operationUuid;

  /// The device's UTC instant in epoch milliseconds; null until taken.
  final int? takenAt;
  const OfflineNumber({
    required this.id,
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.deviceId,
    required this.documentType,
    required this.blockId,
    required this.branchCode,
    required this.seriesCode,
    required this.seriesNumber,
    required this.invoiceNo,
    required this.status,
    this.operationUuid,
    this.takenAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['env'] = Variable<String>(env);
    map['user_id'] = Variable<String>(userId);
    map['company_id'] = Variable<String>(companyId);
    map['branch_id'] = Variable<String>(branchId);
    map['device_id'] = Variable<String>(deviceId);
    map['document_type'] = Variable<String>(documentType);
    map['block_id'] = Variable<int>(blockId);
    map['branch_code'] = Variable<String>(branchCode);
    map['series_code'] = Variable<String>(seriesCode);
    map['series_number'] = Variable<int>(seriesNumber);
    map['invoice_no'] = Variable<String>(invoiceNo);
    map['status'] = Variable<String>(status);
    if (!nullToAbsent || operationUuid != null) {
      map['operation_uuid'] = Variable<String>(operationUuid);
    }
    if (!nullToAbsent || takenAt != null) {
      map['taken_at'] = Variable<int>(takenAt);
    }
    return map;
  }

  OfflineNumbersCompanion toCompanion(bool nullToAbsent) {
    return OfflineNumbersCompanion(
      id: Value(id),
      env: Value(env),
      userId: Value(userId),
      companyId: Value(companyId),
      branchId: Value(branchId),
      deviceId: Value(deviceId),
      documentType: Value(documentType),
      blockId: Value(blockId),
      branchCode: Value(branchCode),
      seriesCode: Value(seriesCode),
      seriesNumber: Value(seriesNumber),
      invoiceNo: Value(invoiceNo),
      status: Value(status),
      operationUuid: operationUuid == null && nullToAbsent
          ? const Value.absent()
          : Value(operationUuid),
      takenAt: takenAt == null && nullToAbsent
          ? const Value.absent()
          : Value(takenAt),
    );
  }

  factory OfflineNumber.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return OfflineNumber(
      id: serializer.fromJson<int>(json['id']),
      env: serializer.fromJson<String>(json['env']),
      userId: serializer.fromJson<String>(json['userId']),
      companyId: serializer.fromJson<String>(json['companyId']),
      branchId: serializer.fromJson<String>(json['branchId']),
      deviceId: serializer.fromJson<String>(json['deviceId']),
      documentType: serializer.fromJson<String>(json['documentType']),
      blockId: serializer.fromJson<int>(json['blockId']),
      branchCode: serializer.fromJson<String>(json['branchCode']),
      seriesCode: serializer.fromJson<String>(json['seriesCode']),
      seriesNumber: serializer.fromJson<int>(json['seriesNumber']),
      invoiceNo: serializer.fromJson<String>(json['invoiceNo']),
      status: serializer.fromJson<String>(json['status']),
      operationUuid: serializer.fromJson<String?>(json['operationUuid']),
      takenAt: serializer.fromJson<int?>(json['takenAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'env': serializer.toJson<String>(env),
      'userId': serializer.toJson<String>(userId),
      'companyId': serializer.toJson<String>(companyId),
      'branchId': serializer.toJson<String>(branchId),
      'deviceId': serializer.toJson<String>(deviceId),
      'documentType': serializer.toJson<String>(documentType),
      'blockId': serializer.toJson<int>(blockId),
      'branchCode': serializer.toJson<String>(branchCode),
      'seriesCode': serializer.toJson<String>(seriesCode),
      'seriesNumber': serializer.toJson<int>(seriesNumber),
      'invoiceNo': serializer.toJson<String>(invoiceNo),
      'status': serializer.toJson<String>(status),
      'operationUuid': serializer.toJson<String?>(operationUuid),
      'takenAt': serializer.toJson<int?>(takenAt),
    };
  }

  OfflineNumber copyWith({
    int? id,
    String? env,
    String? userId,
    String? companyId,
    String? branchId,
    String? deviceId,
    String? documentType,
    int? blockId,
    String? branchCode,
    String? seriesCode,
    int? seriesNumber,
    String? invoiceNo,
    String? status,
    Value<String?> operationUuid = const Value.absent(),
    Value<int?> takenAt = const Value.absent(),
  }) => OfflineNumber(
    id: id ?? this.id,
    env: env ?? this.env,
    userId: userId ?? this.userId,
    companyId: companyId ?? this.companyId,
    branchId: branchId ?? this.branchId,
    deviceId: deviceId ?? this.deviceId,
    documentType: documentType ?? this.documentType,
    blockId: blockId ?? this.blockId,
    branchCode: branchCode ?? this.branchCode,
    seriesCode: seriesCode ?? this.seriesCode,
    seriesNumber: seriesNumber ?? this.seriesNumber,
    invoiceNo: invoiceNo ?? this.invoiceNo,
    status: status ?? this.status,
    operationUuid: operationUuid.present
        ? operationUuid.value
        : this.operationUuid,
    takenAt: takenAt.present ? takenAt.value : this.takenAt,
  );
  OfflineNumber copyWithCompanion(OfflineNumbersCompanion data) {
    return OfflineNumber(
      id: data.id.present ? data.id.value : this.id,
      env: data.env.present ? data.env.value : this.env,
      userId: data.userId.present ? data.userId.value : this.userId,
      companyId: data.companyId.present ? data.companyId.value : this.companyId,
      branchId: data.branchId.present ? data.branchId.value : this.branchId,
      deviceId: data.deviceId.present ? data.deviceId.value : this.deviceId,
      documentType: data.documentType.present
          ? data.documentType.value
          : this.documentType,
      blockId: data.blockId.present ? data.blockId.value : this.blockId,
      branchCode: data.branchCode.present
          ? data.branchCode.value
          : this.branchCode,
      seriesCode: data.seriesCode.present
          ? data.seriesCode.value
          : this.seriesCode,
      seriesNumber: data.seriesNumber.present
          ? data.seriesNumber.value
          : this.seriesNumber,
      invoiceNo: data.invoiceNo.present ? data.invoiceNo.value : this.invoiceNo,
      status: data.status.present ? data.status.value : this.status,
      operationUuid: data.operationUuid.present
          ? data.operationUuid.value
          : this.operationUuid,
      takenAt: data.takenAt.present ? data.takenAt.value : this.takenAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('OfflineNumber(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('deviceId: $deviceId, ')
          ..write('documentType: $documentType, ')
          ..write('blockId: $blockId, ')
          ..write('branchCode: $branchCode, ')
          ..write('seriesCode: $seriesCode, ')
          ..write('seriesNumber: $seriesNumber, ')
          ..write('invoiceNo: $invoiceNo, ')
          ..write('status: $status, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('takenAt: $takenAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    env,
    userId,
    companyId,
    branchId,
    deviceId,
    documentType,
    blockId,
    branchCode,
    seriesCode,
    seriesNumber,
    invoiceNo,
    status,
    operationUuid,
    takenAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is OfflineNumber &&
          other.id == this.id &&
          other.env == this.env &&
          other.userId == this.userId &&
          other.companyId == this.companyId &&
          other.branchId == this.branchId &&
          other.deviceId == this.deviceId &&
          other.documentType == this.documentType &&
          other.blockId == this.blockId &&
          other.branchCode == this.branchCode &&
          other.seriesCode == this.seriesCode &&
          other.seriesNumber == this.seriesNumber &&
          other.invoiceNo == this.invoiceNo &&
          other.status == this.status &&
          other.operationUuid == this.operationUuid &&
          other.takenAt == this.takenAt);
}

class OfflineNumbersCompanion extends UpdateCompanion<OfflineNumber> {
  final Value<int> id;
  final Value<String> env;
  final Value<String> userId;
  final Value<String> companyId;
  final Value<String> branchId;
  final Value<String> deviceId;
  final Value<String> documentType;
  final Value<int> blockId;
  final Value<String> branchCode;
  final Value<String> seriesCode;
  final Value<int> seriesNumber;
  final Value<String> invoiceNo;
  final Value<String> status;
  final Value<String?> operationUuid;
  final Value<int?> takenAt;
  const OfflineNumbersCompanion({
    this.id = const Value.absent(),
    this.env = const Value.absent(),
    this.userId = const Value.absent(),
    this.companyId = const Value.absent(),
    this.branchId = const Value.absent(),
    this.deviceId = const Value.absent(),
    this.documentType = const Value.absent(),
    this.blockId = const Value.absent(),
    this.branchCode = const Value.absent(),
    this.seriesCode = const Value.absent(),
    this.seriesNumber = const Value.absent(),
    this.invoiceNo = const Value.absent(),
    this.status = const Value.absent(),
    this.operationUuid = const Value.absent(),
    this.takenAt = const Value.absent(),
  });
  OfflineNumbersCompanion.insert({
    this.id = const Value.absent(),
    required String env,
    required String userId,
    required String companyId,
    required String branchId,
    required String deviceId,
    required String documentType,
    required int blockId,
    required String branchCode,
    required String seriesCode,
    required int seriesNumber,
    required String invoiceNo,
    required String status,
    this.operationUuid = const Value.absent(),
    this.takenAt = const Value.absent(),
  }) : env = Value(env),
       userId = Value(userId),
       companyId = Value(companyId),
       branchId = Value(branchId),
       deviceId = Value(deviceId),
       documentType = Value(documentType),
       blockId = Value(blockId),
       branchCode = Value(branchCode),
       seriesCode = Value(seriesCode),
       seriesNumber = Value(seriesNumber),
       invoiceNo = Value(invoiceNo),
       status = Value(status);
  static Insertable<OfflineNumber> custom({
    Expression<int>? id,
    Expression<String>? env,
    Expression<String>? userId,
    Expression<String>? companyId,
    Expression<String>? branchId,
    Expression<String>? deviceId,
    Expression<String>? documentType,
    Expression<int>? blockId,
    Expression<String>? branchCode,
    Expression<String>? seriesCode,
    Expression<int>? seriesNumber,
    Expression<String>? invoiceNo,
    Expression<String>? status,
    Expression<String>? operationUuid,
    Expression<int>? takenAt,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (env != null) 'env': env,
      if (userId != null) 'user_id': userId,
      if (companyId != null) 'company_id': companyId,
      if (branchId != null) 'branch_id': branchId,
      if (deviceId != null) 'device_id': deviceId,
      if (documentType != null) 'document_type': documentType,
      if (blockId != null) 'block_id': blockId,
      if (branchCode != null) 'branch_code': branchCode,
      if (seriesCode != null) 'series_code': seriesCode,
      if (seriesNumber != null) 'series_number': seriesNumber,
      if (invoiceNo != null) 'invoice_no': invoiceNo,
      if (status != null) 'status': status,
      if (operationUuid != null) 'operation_uuid': operationUuid,
      if (takenAt != null) 'taken_at': takenAt,
    });
  }

  OfflineNumbersCompanion copyWith({
    Value<int>? id,
    Value<String>? env,
    Value<String>? userId,
    Value<String>? companyId,
    Value<String>? branchId,
    Value<String>? deviceId,
    Value<String>? documentType,
    Value<int>? blockId,
    Value<String>? branchCode,
    Value<String>? seriesCode,
    Value<int>? seriesNumber,
    Value<String>? invoiceNo,
    Value<String>? status,
    Value<String?>? operationUuid,
    Value<int?>? takenAt,
  }) {
    return OfflineNumbersCompanion(
      id: id ?? this.id,
      env: env ?? this.env,
      userId: userId ?? this.userId,
      companyId: companyId ?? this.companyId,
      branchId: branchId ?? this.branchId,
      deviceId: deviceId ?? this.deviceId,
      documentType: documentType ?? this.documentType,
      blockId: blockId ?? this.blockId,
      branchCode: branchCode ?? this.branchCode,
      seriesCode: seriesCode ?? this.seriesCode,
      seriesNumber: seriesNumber ?? this.seriesNumber,
      invoiceNo: invoiceNo ?? this.invoiceNo,
      status: status ?? this.status,
      operationUuid: operationUuid ?? this.operationUuid,
      takenAt: takenAt ?? this.takenAt,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (env.present) {
      map['env'] = Variable<String>(env.value);
    }
    if (userId.present) {
      map['user_id'] = Variable<String>(userId.value);
    }
    if (companyId.present) {
      map['company_id'] = Variable<String>(companyId.value);
    }
    if (branchId.present) {
      map['branch_id'] = Variable<String>(branchId.value);
    }
    if (deviceId.present) {
      map['device_id'] = Variable<String>(deviceId.value);
    }
    if (documentType.present) {
      map['document_type'] = Variable<String>(documentType.value);
    }
    if (blockId.present) {
      map['block_id'] = Variable<int>(blockId.value);
    }
    if (branchCode.present) {
      map['branch_code'] = Variable<String>(branchCode.value);
    }
    if (seriesCode.present) {
      map['series_code'] = Variable<String>(seriesCode.value);
    }
    if (seriesNumber.present) {
      map['series_number'] = Variable<int>(seriesNumber.value);
    }
    if (invoiceNo.present) {
      map['invoice_no'] = Variable<String>(invoiceNo.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (operationUuid.present) {
      map['operation_uuid'] = Variable<String>(operationUuid.value);
    }
    if (takenAt.present) {
      map['taken_at'] = Variable<int>(takenAt.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('OfflineNumbersCompanion(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('deviceId: $deviceId, ')
          ..write('documentType: $documentType, ')
          ..write('blockId: $blockId, ')
          ..write('branchCode: $branchCode, ')
          ..write('seriesCode: $seriesCode, ')
          ..write('seriesNumber: $seriesNumber, ')
          ..write('invoiceNo: $invoiceNo, ')
          ..write('status: $status, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('takenAt: $takenAt')
          ..write(')'))
        .toString();
  }
}

class $OfflineIssuedInvoicesTable extends OfflineIssuedInvoices
    with TableInfo<$OfflineIssuedInvoicesTable, OfflineIssuedInvoice> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $OfflineIssuedInvoicesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'PRIMARY KEY AUTOINCREMENT',
    ),
  );
  static const VerificationMeta _envMeta = const VerificationMeta('env');
  @override
  late final GeneratedColumn<String> env = GeneratedColumn<String>(
    'env',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _userIdMeta = const VerificationMeta('userId');
  @override
  late final GeneratedColumn<String> userId = GeneratedColumn<String>(
    'user_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _companyIdMeta = const VerificationMeta(
    'companyId',
  );
  @override
  late final GeneratedColumn<String> companyId = GeneratedColumn<String>(
    'company_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _branchIdMeta = const VerificationMeta(
    'branchId',
  );
  @override
  late final GeneratedColumn<String> branchId = GeneratedColumn<String>(
    'branch_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _operationUuidMeta = const VerificationMeta(
    'operationUuid',
  );
  @override
  late final GeneratedColumn<String> operationUuid = GeneratedColumn<String>(
    'operation_uuid',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _deviceIdMeta = const VerificationMeta(
    'deviceId',
  );
  @override
  late final GeneratedColumn<String> deviceId = GeneratedColumn<String>(
    'device_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _blockIdMeta = const VerificationMeta(
    'blockId',
  );
  @override
  late final GeneratedColumn<int> blockId = GeneratedColumn<int>(
    'block_id',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _seriesNumberMeta = const VerificationMeta(
    'seriesNumber',
  );
  @override
  late final GeneratedColumn<int> seriesNumber = GeneratedColumn<int>(
    'series_number',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _invoiceNoMeta = const VerificationMeta(
    'invoiceNo',
  );
  @override
  late final GeneratedColumn<String> invoiceNo = GeneratedColumn<String>(
    'invoice_no',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _issuedDateMeta = const VerificationMeta(
    'issuedDate',
  );
  @override
  late final GeneratedColumn<String> issuedDate = GeneratedColumn<String>(
    'issued_date',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _issuedAtDeviceMeta = const VerificationMeta(
    'issuedAtDevice',
  );
  @override
  late final GeneratedColumn<int> issuedAtDevice = GeneratedColumn<int>(
    'issued_at_device',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _printedTotalsJsonMeta = const VerificationMeta(
    'printedTotalsJson',
  );
  @override
  late final GeneratedColumn<String> printedTotalsJson =
      GeneratedColumn<String>(
        'printed_totals_json',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: true,
      );
  static const VerificationMeta _printJsonMeta = const VerificationMeta(
    'printJson',
  );
  @override
  late final GeneratedColumn<String> printJson = GeneratedColumn<String>(
    'print_json',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _stateMeta = const VerificationMeta('state');
  @override
  late final GeneratedColumn<String> state = GeneratedColumn<String>(
    'state',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _serverInvoiceIdMeta = const VerificationMeta(
    'serverInvoiceId',
  );
  @override
  late final GeneratedColumn<String> serverInvoiceId = GeneratedColumn<String>(
    'server_invoice_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _resultJsonMeta = const VerificationMeta(
    'resultJson',
  );
  @override
  late final GeneratedColumn<String> resultJson = GeneratedColumn<String>(
    'result_json',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _lastErrorMeta = const VerificationMeta(
    'lastError',
  );
  @override
  late final GeneratedColumn<String> lastError = GeneratedColumn<String>(
    'last_error',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    env,
    userId,
    companyId,
    branchId,
    operationUuid,
    deviceId,
    blockId,
    seriesNumber,
    invoiceNo,
    issuedDate,
    issuedAtDevice,
    printedTotalsJson,
    printJson,
    state,
    serverInvoiceId,
    resultJson,
    lastError,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'offline_issued_invoice';
  @override
  VerificationContext validateIntegrity(
    Insertable<OfflineIssuedInvoice> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('env')) {
      context.handle(
        _envMeta,
        env.isAcceptableOrUnknown(data['env']!, _envMeta),
      );
    } else if (isInserting) {
      context.missing(_envMeta);
    }
    if (data.containsKey('user_id')) {
      context.handle(
        _userIdMeta,
        userId.isAcceptableOrUnknown(data['user_id']!, _userIdMeta),
      );
    } else if (isInserting) {
      context.missing(_userIdMeta);
    }
    if (data.containsKey('company_id')) {
      context.handle(
        _companyIdMeta,
        companyId.isAcceptableOrUnknown(data['company_id']!, _companyIdMeta),
      );
    } else if (isInserting) {
      context.missing(_companyIdMeta);
    }
    if (data.containsKey('branch_id')) {
      context.handle(
        _branchIdMeta,
        branchId.isAcceptableOrUnknown(data['branch_id']!, _branchIdMeta),
      );
    } else if (isInserting) {
      context.missing(_branchIdMeta);
    }
    if (data.containsKey('operation_uuid')) {
      context.handle(
        _operationUuidMeta,
        operationUuid.isAcceptableOrUnknown(
          data['operation_uuid']!,
          _operationUuidMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_operationUuidMeta);
    }
    if (data.containsKey('device_id')) {
      context.handle(
        _deviceIdMeta,
        deviceId.isAcceptableOrUnknown(data['device_id']!, _deviceIdMeta),
      );
    } else if (isInserting) {
      context.missing(_deviceIdMeta);
    }
    if (data.containsKey('block_id')) {
      context.handle(
        _blockIdMeta,
        blockId.isAcceptableOrUnknown(data['block_id']!, _blockIdMeta),
      );
    } else if (isInserting) {
      context.missing(_blockIdMeta);
    }
    if (data.containsKey('series_number')) {
      context.handle(
        _seriesNumberMeta,
        seriesNumber.isAcceptableOrUnknown(
          data['series_number']!,
          _seriesNumberMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_seriesNumberMeta);
    }
    if (data.containsKey('invoice_no')) {
      context.handle(
        _invoiceNoMeta,
        invoiceNo.isAcceptableOrUnknown(data['invoice_no']!, _invoiceNoMeta),
      );
    } else if (isInserting) {
      context.missing(_invoiceNoMeta);
    }
    if (data.containsKey('issued_date')) {
      context.handle(
        _issuedDateMeta,
        issuedDate.isAcceptableOrUnknown(data['issued_date']!, _issuedDateMeta),
      );
    } else if (isInserting) {
      context.missing(_issuedDateMeta);
    }
    if (data.containsKey('issued_at_device')) {
      context.handle(
        _issuedAtDeviceMeta,
        issuedAtDevice.isAcceptableOrUnknown(
          data['issued_at_device']!,
          _issuedAtDeviceMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_issuedAtDeviceMeta);
    }
    if (data.containsKey('printed_totals_json')) {
      context.handle(
        _printedTotalsJsonMeta,
        printedTotalsJson.isAcceptableOrUnknown(
          data['printed_totals_json']!,
          _printedTotalsJsonMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_printedTotalsJsonMeta);
    }
    if (data.containsKey('print_json')) {
      context.handle(
        _printJsonMeta,
        printJson.isAcceptableOrUnknown(data['print_json']!, _printJsonMeta),
      );
    } else if (isInserting) {
      context.missing(_printJsonMeta);
    }
    if (data.containsKey('state')) {
      context.handle(
        _stateMeta,
        state.isAcceptableOrUnknown(data['state']!, _stateMeta),
      );
    } else if (isInserting) {
      context.missing(_stateMeta);
    }
    if (data.containsKey('server_invoice_id')) {
      context.handle(
        _serverInvoiceIdMeta,
        serverInvoiceId.isAcceptableOrUnknown(
          data['server_invoice_id']!,
          _serverInvoiceIdMeta,
        ),
      );
    }
    if (data.containsKey('result_json')) {
      context.handle(
        _resultJsonMeta,
        resultJson.isAcceptableOrUnknown(data['result_json']!, _resultJsonMeta),
      );
    }
    if (data.containsKey('last_error')) {
      context.handle(
        _lastErrorMeta,
        lastError.isAcceptableOrUnknown(data['last_error']!, _lastErrorMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  OfflineIssuedInvoice map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return OfflineIssuedInvoice(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}id'],
      )!,
      env: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}env'],
      )!,
      userId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}user_id'],
      )!,
      companyId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}company_id'],
      )!,
      branchId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}branch_id'],
      )!,
      operationUuid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}operation_uuid'],
      )!,
      deviceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}device_id'],
      )!,
      blockId: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}block_id'],
      )!,
      seriesNumber: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}series_number'],
      )!,
      invoiceNo: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}invoice_no'],
      )!,
      issuedDate: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}issued_date'],
      )!,
      issuedAtDevice: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}issued_at_device'],
      )!,
      printedTotalsJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}printed_totals_json'],
      )!,
      printJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}print_json'],
      )!,
      state: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}state'],
      )!,
      serverInvoiceId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}server_invoice_id'],
      ),
      resultJson: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}result_json'],
      ),
      lastError: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}last_error'],
      ),
    );
  }

  @override
  $OfflineIssuedInvoicesTable createAlias(String alias) {
    return $OfflineIssuedInvoicesTable(attachedDatabase, alias);
  }
}

class OfflineIssuedInvoice extends DataClass
    implements Insertable<OfflineIssuedInvoice> {
  final int id;
  final String env;
  final String userId;
  final String companyId;
  final String branchId;

  /// The offline draft's operation UUID; also the sync's `operationId` and
  /// `Idempotency-Key`.
  final String operationUuid;
  final String deviceId;
  final int blockId;
  final int seriesNumber;

  /// The number exactly as printed (prefix and leading zeros kept, P05).
  final String invoiceNo;

  /// The Asia/Manila date printed on the invoice (`YYYY-MM-DD`, P06).
  final String issuedDate;

  /// The device's UTC instant of issue in epoch milliseconds (provenance).
  final int issuedAtDevice;

  /// The exact printed figures: the sync's `printedTotals`, decimal strings.
  final String printedTotalsJson;

  /// The full printed invoice (seller, buyer, lines, totals) as JSON, so it
  /// prints the same again later. Never holds a token or a URL.
  final String printJson;

  /// `issued` (on this phone, not sent), `syncing`, `unconfirmed`, `synced`
  /// or `refused` (the server refused it; it stays, with its reason).
  final String state;
  final String? serverInvoiceId;

  /// The server's answer to the sync (`totalsMatch`, `reviewReasons`, ...).
  final String? resultJson;
  final String? lastError;
  const OfflineIssuedInvoice({
    required this.id,
    required this.env,
    required this.userId,
    required this.companyId,
    required this.branchId,
    required this.operationUuid,
    required this.deviceId,
    required this.blockId,
    required this.seriesNumber,
    required this.invoiceNo,
    required this.issuedDate,
    required this.issuedAtDevice,
    required this.printedTotalsJson,
    required this.printJson,
    required this.state,
    this.serverInvoiceId,
    this.resultJson,
    this.lastError,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['env'] = Variable<String>(env);
    map['user_id'] = Variable<String>(userId);
    map['company_id'] = Variable<String>(companyId);
    map['branch_id'] = Variable<String>(branchId);
    map['operation_uuid'] = Variable<String>(operationUuid);
    map['device_id'] = Variable<String>(deviceId);
    map['block_id'] = Variable<int>(blockId);
    map['series_number'] = Variable<int>(seriesNumber);
    map['invoice_no'] = Variable<String>(invoiceNo);
    map['issued_date'] = Variable<String>(issuedDate);
    map['issued_at_device'] = Variable<int>(issuedAtDevice);
    map['printed_totals_json'] = Variable<String>(printedTotalsJson);
    map['print_json'] = Variable<String>(printJson);
    map['state'] = Variable<String>(state);
    if (!nullToAbsent || serverInvoiceId != null) {
      map['server_invoice_id'] = Variable<String>(serverInvoiceId);
    }
    if (!nullToAbsent || resultJson != null) {
      map['result_json'] = Variable<String>(resultJson);
    }
    if (!nullToAbsent || lastError != null) {
      map['last_error'] = Variable<String>(lastError);
    }
    return map;
  }

  OfflineIssuedInvoicesCompanion toCompanion(bool nullToAbsent) {
    return OfflineIssuedInvoicesCompanion(
      id: Value(id),
      env: Value(env),
      userId: Value(userId),
      companyId: Value(companyId),
      branchId: Value(branchId),
      operationUuid: Value(operationUuid),
      deviceId: Value(deviceId),
      blockId: Value(blockId),
      seriesNumber: Value(seriesNumber),
      invoiceNo: Value(invoiceNo),
      issuedDate: Value(issuedDate),
      issuedAtDevice: Value(issuedAtDevice),
      printedTotalsJson: Value(printedTotalsJson),
      printJson: Value(printJson),
      state: Value(state),
      serverInvoiceId: serverInvoiceId == null && nullToAbsent
          ? const Value.absent()
          : Value(serverInvoiceId),
      resultJson: resultJson == null && nullToAbsent
          ? const Value.absent()
          : Value(resultJson),
      lastError: lastError == null && nullToAbsent
          ? const Value.absent()
          : Value(lastError),
    );
  }

  factory OfflineIssuedInvoice.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return OfflineIssuedInvoice(
      id: serializer.fromJson<int>(json['id']),
      env: serializer.fromJson<String>(json['env']),
      userId: serializer.fromJson<String>(json['userId']),
      companyId: serializer.fromJson<String>(json['companyId']),
      branchId: serializer.fromJson<String>(json['branchId']),
      operationUuid: serializer.fromJson<String>(json['operationUuid']),
      deviceId: serializer.fromJson<String>(json['deviceId']),
      blockId: serializer.fromJson<int>(json['blockId']),
      seriesNumber: serializer.fromJson<int>(json['seriesNumber']),
      invoiceNo: serializer.fromJson<String>(json['invoiceNo']),
      issuedDate: serializer.fromJson<String>(json['issuedDate']),
      issuedAtDevice: serializer.fromJson<int>(json['issuedAtDevice']),
      printedTotalsJson: serializer.fromJson<String>(json['printedTotalsJson']),
      printJson: serializer.fromJson<String>(json['printJson']),
      state: serializer.fromJson<String>(json['state']),
      serverInvoiceId: serializer.fromJson<String?>(json['serverInvoiceId']),
      resultJson: serializer.fromJson<String?>(json['resultJson']),
      lastError: serializer.fromJson<String?>(json['lastError']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'env': serializer.toJson<String>(env),
      'userId': serializer.toJson<String>(userId),
      'companyId': serializer.toJson<String>(companyId),
      'branchId': serializer.toJson<String>(branchId),
      'operationUuid': serializer.toJson<String>(operationUuid),
      'deviceId': serializer.toJson<String>(deviceId),
      'blockId': serializer.toJson<int>(blockId),
      'seriesNumber': serializer.toJson<int>(seriesNumber),
      'invoiceNo': serializer.toJson<String>(invoiceNo),
      'issuedDate': serializer.toJson<String>(issuedDate),
      'issuedAtDevice': serializer.toJson<int>(issuedAtDevice),
      'printedTotalsJson': serializer.toJson<String>(printedTotalsJson),
      'printJson': serializer.toJson<String>(printJson),
      'state': serializer.toJson<String>(state),
      'serverInvoiceId': serializer.toJson<String?>(serverInvoiceId),
      'resultJson': serializer.toJson<String?>(resultJson),
      'lastError': serializer.toJson<String?>(lastError),
    };
  }

  OfflineIssuedInvoice copyWith({
    int? id,
    String? env,
    String? userId,
    String? companyId,
    String? branchId,
    String? operationUuid,
    String? deviceId,
    int? blockId,
    int? seriesNumber,
    String? invoiceNo,
    String? issuedDate,
    int? issuedAtDevice,
    String? printedTotalsJson,
    String? printJson,
    String? state,
    Value<String?> serverInvoiceId = const Value.absent(),
    Value<String?> resultJson = const Value.absent(),
    Value<String?> lastError = const Value.absent(),
  }) => OfflineIssuedInvoice(
    id: id ?? this.id,
    env: env ?? this.env,
    userId: userId ?? this.userId,
    companyId: companyId ?? this.companyId,
    branchId: branchId ?? this.branchId,
    operationUuid: operationUuid ?? this.operationUuid,
    deviceId: deviceId ?? this.deviceId,
    blockId: blockId ?? this.blockId,
    seriesNumber: seriesNumber ?? this.seriesNumber,
    invoiceNo: invoiceNo ?? this.invoiceNo,
    issuedDate: issuedDate ?? this.issuedDate,
    issuedAtDevice: issuedAtDevice ?? this.issuedAtDevice,
    printedTotalsJson: printedTotalsJson ?? this.printedTotalsJson,
    printJson: printJson ?? this.printJson,
    state: state ?? this.state,
    serverInvoiceId: serverInvoiceId.present
        ? serverInvoiceId.value
        : this.serverInvoiceId,
    resultJson: resultJson.present ? resultJson.value : this.resultJson,
    lastError: lastError.present ? lastError.value : this.lastError,
  );
  OfflineIssuedInvoice copyWithCompanion(OfflineIssuedInvoicesCompanion data) {
    return OfflineIssuedInvoice(
      id: data.id.present ? data.id.value : this.id,
      env: data.env.present ? data.env.value : this.env,
      userId: data.userId.present ? data.userId.value : this.userId,
      companyId: data.companyId.present ? data.companyId.value : this.companyId,
      branchId: data.branchId.present ? data.branchId.value : this.branchId,
      operationUuid: data.operationUuid.present
          ? data.operationUuid.value
          : this.operationUuid,
      deviceId: data.deviceId.present ? data.deviceId.value : this.deviceId,
      blockId: data.blockId.present ? data.blockId.value : this.blockId,
      seriesNumber: data.seriesNumber.present
          ? data.seriesNumber.value
          : this.seriesNumber,
      invoiceNo: data.invoiceNo.present ? data.invoiceNo.value : this.invoiceNo,
      issuedDate: data.issuedDate.present
          ? data.issuedDate.value
          : this.issuedDate,
      issuedAtDevice: data.issuedAtDevice.present
          ? data.issuedAtDevice.value
          : this.issuedAtDevice,
      printedTotalsJson: data.printedTotalsJson.present
          ? data.printedTotalsJson.value
          : this.printedTotalsJson,
      printJson: data.printJson.present ? data.printJson.value : this.printJson,
      state: data.state.present ? data.state.value : this.state,
      serverInvoiceId: data.serverInvoiceId.present
          ? data.serverInvoiceId.value
          : this.serverInvoiceId,
      resultJson: data.resultJson.present
          ? data.resultJson.value
          : this.resultJson,
      lastError: data.lastError.present ? data.lastError.value : this.lastError,
    );
  }

  @override
  String toString() {
    return (StringBuffer('OfflineIssuedInvoice(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('deviceId: $deviceId, ')
          ..write('blockId: $blockId, ')
          ..write('seriesNumber: $seriesNumber, ')
          ..write('invoiceNo: $invoiceNo, ')
          ..write('issuedDate: $issuedDate, ')
          ..write('issuedAtDevice: $issuedAtDevice, ')
          ..write('printedTotalsJson: $printedTotalsJson, ')
          ..write('printJson: $printJson, ')
          ..write('state: $state, ')
          ..write('serverInvoiceId: $serverInvoiceId, ')
          ..write('resultJson: $resultJson, ')
          ..write('lastError: $lastError')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    env,
    userId,
    companyId,
    branchId,
    operationUuid,
    deviceId,
    blockId,
    seriesNumber,
    invoiceNo,
    issuedDate,
    issuedAtDevice,
    printedTotalsJson,
    printJson,
    state,
    serverInvoiceId,
    resultJson,
    lastError,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is OfflineIssuedInvoice &&
          other.id == this.id &&
          other.env == this.env &&
          other.userId == this.userId &&
          other.companyId == this.companyId &&
          other.branchId == this.branchId &&
          other.operationUuid == this.operationUuid &&
          other.deviceId == this.deviceId &&
          other.blockId == this.blockId &&
          other.seriesNumber == this.seriesNumber &&
          other.invoiceNo == this.invoiceNo &&
          other.issuedDate == this.issuedDate &&
          other.issuedAtDevice == this.issuedAtDevice &&
          other.printedTotalsJson == this.printedTotalsJson &&
          other.printJson == this.printJson &&
          other.state == this.state &&
          other.serverInvoiceId == this.serverInvoiceId &&
          other.resultJson == this.resultJson &&
          other.lastError == this.lastError);
}

class OfflineIssuedInvoicesCompanion
    extends UpdateCompanion<OfflineIssuedInvoice> {
  final Value<int> id;
  final Value<String> env;
  final Value<String> userId;
  final Value<String> companyId;
  final Value<String> branchId;
  final Value<String> operationUuid;
  final Value<String> deviceId;
  final Value<int> blockId;
  final Value<int> seriesNumber;
  final Value<String> invoiceNo;
  final Value<String> issuedDate;
  final Value<int> issuedAtDevice;
  final Value<String> printedTotalsJson;
  final Value<String> printJson;
  final Value<String> state;
  final Value<String?> serverInvoiceId;
  final Value<String?> resultJson;
  final Value<String?> lastError;
  const OfflineIssuedInvoicesCompanion({
    this.id = const Value.absent(),
    this.env = const Value.absent(),
    this.userId = const Value.absent(),
    this.companyId = const Value.absent(),
    this.branchId = const Value.absent(),
    this.operationUuid = const Value.absent(),
    this.deviceId = const Value.absent(),
    this.blockId = const Value.absent(),
    this.seriesNumber = const Value.absent(),
    this.invoiceNo = const Value.absent(),
    this.issuedDate = const Value.absent(),
    this.issuedAtDevice = const Value.absent(),
    this.printedTotalsJson = const Value.absent(),
    this.printJson = const Value.absent(),
    this.state = const Value.absent(),
    this.serverInvoiceId = const Value.absent(),
    this.resultJson = const Value.absent(),
    this.lastError = const Value.absent(),
  });
  OfflineIssuedInvoicesCompanion.insert({
    this.id = const Value.absent(),
    required String env,
    required String userId,
    required String companyId,
    required String branchId,
    required String operationUuid,
    required String deviceId,
    required int blockId,
    required int seriesNumber,
    required String invoiceNo,
    required String issuedDate,
    required int issuedAtDevice,
    required String printedTotalsJson,
    required String printJson,
    required String state,
    this.serverInvoiceId = const Value.absent(),
    this.resultJson = const Value.absent(),
    this.lastError = const Value.absent(),
  }) : env = Value(env),
       userId = Value(userId),
       companyId = Value(companyId),
       branchId = Value(branchId),
       operationUuid = Value(operationUuid),
       deviceId = Value(deviceId),
       blockId = Value(blockId),
       seriesNumber = Value(seriesNumber),
       invoiceNo = Value(invoiceNo),
       issuedDate = Value(issuedDate),
       issuedAtDevice = Value(issuedAtDevice),
       printedTotalsJson = Value(printedTotalsJson),
       printJson = Value(printJson),
       state = Value(state);
  static Insertable<OfflineIssuedInvoice> custom({
    Expression<int>? id,
    Expression<String>? env,
    Expression<String>? userId,
    Expression<String>? companyId,
    Expression<String>? branchId,
    Expression<String>? operationUuid,
    Expression<String>? deviceId,
    Expression<int>? blockId,
    Expression<int>? seriesNumber,
    Expression<String>? invoiceNo,
    Expression<String>? issuedDate,
    Expression<int>? issuedAtDevice,
    Expression<String>? printedTotalsJson,
    Expression<String>? printJson,
    Expression<String>? state,
    Expression<String>? serverInvoiceId,
    Expression<String>? resultJson,
    Expression<String>? lastError,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (env != null) 'env': env,
      if (userId != null) 'user_id': userId,
      if (companyId != null) 'company_id': companyId,
      if (branchId != null) 'branch_id': branchId,
      if (operationUuid != null) 'operation_uuid': operationUuid,
      if (deviceId != null) 'device_id': deviceId,
      if (blockId != null) 'block_id': blockId,
      if (seriesNumber != null) 'series_number': seriesNumber,
      if (invoiceNo != null) 'invoice_no': invoiceNo,
      if (issuedDate != null) 'issued_date': issuedDate,
      if (issuedAtDevice != null) 'issued_at_device': issuedAtDevice,
      if (printedTotalsJson != null) 'printed_totals_json': printedTotalsJson,
      if (printJson != null) 'print_json': printJson,
      if (state != null) 'state': state,
      if (serverInvoiceId != null) 'server_invoice_id': serverInvoiceId,
      if (resultJson != null) 'result_json': resultJson,
      if (lastError != null) 'last_error': lastError,
    });
  }

  OfflineIssuedInvoicesCompanion copyWith({
    Value<int>? id,
    Value<String>? env,
    Value<String>? userId,
    Value<String>? companyId,
    Value<String>? branchId,
    Value<String>? operationUuid,
    Value<String>? deviceId,
    Value<int>? blockId,
    Value<int>? seriesNumber,
    Value<String>? invoiceNo,
    Value<String>? issuedDate,
    Value<int>? issuedAtDevice,
    Value<String>? printedTotalsJson,
    Value<String>? printJson,
    Value<String>? state,
    Value<String?>? serverInvoiceId,
    Value<String?>? resultJson,
    Value<String?>? lastError,
  }) {
    return OfflineIssuedInvoicesCompanion(
      id: id ?? this.id,
      env: env ?? this.env,
      userId: userId ?? this.userId,
      companyId: companyId ?? this.companyId,
      branchId: branchId ?? this.branchId,
      operationUuid: operationUuid ?? this.operationUuid,
      deviceId: deviceId ?? this.deviceId,
      blockId: blockId ?? this.blockId,
      seriesNumber: seriesNumber ?? this.seriesNumber,
      invoiceNo: invoiceNo ?? this.invoiceNo,
      issuedDate: issuedDate ?? this.issuedDate,
      issuedAtDevice: issuedAtDevice ?? this.issuedAtDevice,
      printedTotalsJson: printedTotalsJson ?? this.printedTotalsJson,
      printJson: printJson ?? this.printJson,
      state: state ?? this.state,
      serverInvoiceId: serverInvoiceId ?? this.serverInvoiceId,
      resultJson: resultJson ?? this.resultJson,
      lastError: lastError ?? this.lastError,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (env.present) {
      map['env'] = Variable<String>(env.value);
    }
    if (userId.present) {
      map['user_id'] = Variable<String>(userId.value);
    }
    if (companyId.present) {
      map['company_id'] = Variable<String>(companyId.value);
    }
    if (branchId.present) {
      map['branch_id'] = Variable<String>(branchId.value);
    }
    if (operationUuid.present) {
      map['operation_uuid'] = Variable<String>(operationUuid.value);
    }
    if (deviceId.present) {
      map['device_id'] = Variable<String>(deviceId.value);
    }
    if (blockId.present) {
      map['block_id'] = Variable<int>(blockId.value);
    }
    if (seriesNumber.present) {
      map['series_number'] = Variable<int>(seriesNumber.value);
    }
    if (invoiceNo.present) {
      map['invoice_no'] = Variable<String>(invoiceNo.value);
    }
    if (issuedDate.present) {
      map['issued_date'] = Variable<String>(issuedDate.value);
    }
    if (issuedAtDevice.present) {
      map['issued_at_device'] = Variable<int>(issuedAtDevice.value);
    }
    if (printedTotalsJson.present) {
      map['printed_totals_json'] = Variable<String>(printedTotalsJson.value);
    }
    if (printJson.present) {
      map['print_json'] = Variable<String>(printJson.value);
    }
    if (state.present) {
      map['state'] = Variable<String>(state.value);
    }
    if (serverInvoiceId.present) {
      map['server_invoice_id'] = Variable<String>(serverInvoiceId.value);
    }
    if (resultJson.present) {
      map['result_json'] = Variable<String>(resultJson.value);
    }
    if (lastError.present) {
      map['last_error'] = Variable<String>(lastError.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('OfflineIssuedInvoicesCompanion(')
          ..write('id: $id, ')
          ..write('env: $env, ')
          ..write('userId: $userId, ')
          ..write('companyId: $companyId, ')
          ..write('branchId: $branchId, ')
          ..write('operationUuid: $operationUuid, ')
          ..write('deviceId: $deviceId, ')
          ..write('blockId: $blockId, ')
          ..write('seriesNumber: $seriesNumber, ')
          ..write('invoiceNo: $invoiceNo, ')
          ..write('issuedDate: $issuedDate, ')
          ..write('issuedAtDevice: $issuedAtDevice, ')
          ..write('printedTotalsJson: $printedTotalsJson, ')
          ..write('printJson: $printJson, ')
          ..write('state: $state, ')
          ..write('serverInvoiceId: $serverInvoiceId, ')
          ..write('resultJson: $resultJson, ')
          ..write('lastError: $lastError')
          ..write(')'))
        .toString();
  }
}

abstract class _$LocalDatabase extends GeneratedDatabase {
  _$LocalDatabase(QueryExecutor e) : super(e);
  $LocalDatabaseManager get managers => $LocalDatabaseManager(this);
  late final $CacheEntriesTable cacheEntries = $CacheEntriesTable(this);
  late final $OperationRecordsTable operationRecords = $OperationRecordsTable(
    this,
  );
  late final $PreparedSnapshotsTable preparedSnapshots =
      $PreparedSnapshotsTable(this);
  late final $OfflineDraftsTable offlineDrafts = $OfflineDraftsTable(this);
  late final $OfflineDraftEventsTable offlineDraftEvents =
      $OfflineDraftEventsTable(this);
  late final $OfflineNumbersTable offlineNumbers = $OfflineNumbersTable(this);
  late final $OfflineIssuedInvoicesTable offlineIssuedInvoices =
      $OfflineIssuedInvoicesTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [
    cacheEntries,
    operationRecords,
    preparedSnapshots,
    offlineDrafts,
    offlineDraftEvents,
    offlineNumbers,
    offlineIssuedInvoices,
  ];
}

typedef $$CacheEntriesTableCreateCompanionBuilder =
    CacheEntriesCompanion Function({
      Value<int> id,
      required String env,
      required String userId,
      required String companyId,
      required String branchId,
      required int contextGeneration,
      required String resource,
      required String payloadJson,
      required DateTime fetchedAt,
      Value<DateTime?> expiresAt,
    });
typedef $$CacheEntriesTableUpdateCompanionBuilder =
    CacheEntriesCompanion Function({
      Value<int> id,
      Value<String> env,
      Value<String> userId,
      Value<String> companyId,
      Value<String> branchId,
      Value<int> contextGeneration,
      Value<String> resource,
      Value<String> payloadJson,
      Value<DateTime> fetchedAt,
      Value<DateTime?> expiresAt,
    });

class $$CacheEntriesTableFilterComposer
    extends Composer<_$LocalDatabase, $CacheEntriesTable> {
  $$CacheEntriesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get contextGeneration => $composableBuilder(
    column: $table.contextGeneration,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get resource => $composableBuilder(
    column: $table.resource,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get expiresAt => $composableBuilder(
    column: $table.expiresAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$CacheEntriesTableOrderingComposer
    extends Composer<_$LocalDatabase, $CacheEntriesTable> {
  $$CacheEntriesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get contextGeneration => $composableBuilder(
    column: $table.contextGeneration,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get resource => $composableBuilder(
    column: $table.resource,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get expiresAt => $composableBuilder(
    column: $table.expiresAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$CacheEntriesTableAnnotationComposer
    extends Composer<_$LocalDatabase, $CacheEntriesTable> {
  $$CacheEntriesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get env =>
      $composableBuilder(column: $table.env, builder: (column) => column);

  GeneratedColumn<String> get userId =>
      $composableBuilder(column: $table.userId, builder: (column) => column);

  GeneratedColumn<String> get companyId =>
      $composableBuilder(column: $table.companyId, builder: (column) => column);

  GeneratedColumn<String> get branchId =>
      $composableBuilder(column: $table.branchId, builder: (column) => column);

  GeneratedColumn<int> get contextGeneration => $composableBuilder(
    column: $table.contextGeneration,
    builder: (column) => column,
  );

  GeneratedColumn<String> get resource =>
      $composableBuilder(column: $table.resource, builder: (column) => column);

  GeneratedColumn<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get fetchedAt =>
      $composableBuilder(column: $table.fetchedAt, builder: (column) => column);

  GeneratedColumn<DateTime> get expiresAt =>
      $composableBuilder(column: $table.expiresAt, builder: (column) => column);
}

class $$CacheEntriesTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $CacheEntriesTable,
          CacheEntry,
          $$CacheEntriesTableFilterComposer,
          $$CacheEntriesTableOrderingComposer,
          $$CacheEntriesTableAnnotationComposer,
          $$CacheEntriesTableCreateCompanionBuilder,
          $$CacheEntriesTableUpdateCompanionBuilder,
          (
            CacheEntry,
            BaseReferences<_$LocalDatabase, $CacheEntriesTable, CacheEntry>,
          ),
          CacheEntry,
          PrefetchHooks Function()
        > {
  $$CacheEntriesTableTableManager(_$LocalDatabase db, $CacheEntriesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$CacheEntriesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$CacheEntriesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$CacheEntriesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> env = const Value.absent(),
                Value<String> userId = const Value.absent(),
                Value<String> companyId = const Value.absent(),
                Value<String> branchId = const Value.absent(),
                Value<int> contextGeneration = const Value.absent(),
                Value<String> resource = const Value.absent(),
                Value<String> payloadJson = const Value.absent(),
                Value<DateTime> fetchedAt = const Value.absent(),
                Value<DateTime?> expiresAt = const Value.absent(),
              }) => CacheEntriesCompanion(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                contextGeneration: contextGeneration,
                resource: resource,
                payloadJson: payloadJson,
                fetchedAt: fetchedAt,
                expiresAt: expiresAt,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String env,
                required String userId,
                required String companyId,
                required String branchId,
                required int contextGeneration,
                required String resource,
                required String payloadJson,
                required DateTime fetchedAt,
                Value<DateTime?> expiresAt = const Value.absent(),
              }) => CacheEntriesCompanion.insert(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                contextGeneration: contextGeneration,
                resource: resource,
                payloadJson: payloadJson,
                fetchedAt: fetchedAt,
                expiresAt: expiresAt,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$CacheEntriesTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $CacheEntriesTable,
      CacheEntry,
      $$CacheEntriesTableFilterComposer,
      $$CacheEntriesTableOrderingComposer,
      $$CacheEntriesTableAnnotationComposer,
      $$CacheEntriesTableCreateCompanionBuilder,
      $$CacheEntriesTableUpdateCompanionBuilder,
      (
        CacheEntry,
        BaseReferences<_$LocalDatabase, $CacheEntriesTable, CacheEntry>,
      ),
      CacheEntry,
      PrefetchHooks Function()
    >;
typedef $$OperationRecordsTableCreateCompanionBuilder =
    OperationRecordsCompanion Function({
      required String operationUuid,
      required String kind,
      required String contextJson,
      required String payloadJson,
      required String payloadHash,
      required String state,
      required bool replaySafe,
      Value<String?> serverRecordId,
      required DateTime createdAt,
      Value<DateTime?> lastAttemptAt,
      Value<int> rowid,
    });
typedef $$OperationRecordsTableUpdateCompanionBuilder =
    OperationRecordsCompanion Function({
      Value<String> operationUuid,
      Value<String> kind,
      Value<String> contextJson,
      Value<String> payloadJson,
      Value<String> payloadHash,
      Value<String> state,
      Value<bool> replaySafe,
      Value<String?> serverRecordId,
      Value<DateTime> createdAt,
      Value<DateTime?> lastAttemptAt,
      Value<int> rowid,
    });

class $$OperationRecordsTableFilterComposer
    extends Composer<_$LocalDatabase, $OperationRecordsTable> {
  $$OperationRecordsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get contextJson => $composableBuilder(
    column: $table.contextJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get state => $composableBuilder(
    column: $table.state,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get replaySafe => $composableBuilder(
    column: $table.replaySafe,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get serverRecordId => $composableBuilder(
    column: $table.serverRecordId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get lastAttemptAt => $composableBuilder(
    column: $table.lastAttemptAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$OperationRecordsTableOrderingComposer
    extends Composer<_$LocalDatabase, $OperationRecordsTable> {
  $$OperationRecordsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get kind => $composableBuilder(
    column: $table.kind,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get contextJson => $composableBuilder(
    column: $table.contextJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get state => $composableBuilder(
    column: $table.state,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<bool> get replaySafe => $composableBuilder(
    column: $table.replaySafe,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get serverRecordId => $composableBuilder(
    column: $table.serverRecordId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get lastAttemptAt => $composableBuilder(
    column: $table.lastAttemptAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$OperationRecordsTableAnnotationComposer
    extends Composer<_$LocalDatabase, $OperationRecordsTable> {
  $$OperationRecordsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => column,
  );

  GeneratedColumn<String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<String> get contextJson => $composableBuilder(
    column: $table.contextJson,
    builder: (column) => column,
  );

  GeneratedColumn<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => column,
  );

  GeneratedColumn<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => column,
  );

  GeneratedColumn<String> get state =>
      $composableBuilder(column: $table.state, builder: (column) => column);

  GeneratedColumn<bool> get replaySafe => $composableBuilder(
    column: $table.replaySafe,
    builder: (column) => column,
  );

  GeneratedColumn<String> get serverRecordId => $composableBuilder(
    column: $table.serverRecordId,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);

  GeneratedColumn<DateTime> get lastAttemptAt => $composableBuilder(
    column: $table.lastAttemptAt,
    builder: (column) => column,
  );
}

class $$OperationRecordsTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $OperationRecordsTable,
          OperationRecord,
          $$OperationRecordsTableFilterComposer,
          $$OperationRecordsTableOrderingComposer,
          $$OperationRecordsTableAnnotationComposer,
          $$OperationRecordsTableCreateCompanionBuilder,
          $$OperationRecordsTableUpdateCompanionBuilder,
          (
            OperationRecord,
            BaseReferences<
              _$LocalDatabase,
              $OperationRecordsTable,
              OperationRecord
            >,
          ),
          OperationRecord,
          PrefetchHooks Function()
        > {
  $$OperationRecordsTableTableManager(
    _$LocalDatabase db,
    $OperationRecordsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$OperationRecordsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$OperationRecordsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$OperationRecordsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> operationUuid = const Value.absent(),
                Value<String> kind = const Value.absent(),
                Value<String> contextJson = const Value.absent(),
                Value<String> payloadJson = const Value.absent(),
                Value<String> payloadHash = const Value.absent(),
                Value<String> state = const Value.absent(),
                Value<bool> replaySafe = const Value.absent(),
                Value<String?> serverRecordId = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<DateTime?> lastAttemptAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => OperationRecordsCompanion(
                operationUuid: operationUuid,
                kind: kind,
                contextJson: contextJson,
                payloadJson: payloadJson,
                payloadHash: payloadHash,
                state: state,
                replaySafe: replaySafe,
                serverRecordId: serverRecordId,
                createdAt: createdAt,
                lastAttemptAt: lastAttemptAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String operationUuid,
                required String kind,
                required String contextJson,
                required String payloadJson,
                required String payloadHash,
                required String state,
                required bool replaySafe,
                Value<String?> serverRecordId = const Value.absent(),
                required DateTime createdAt,
                Value<DateTime?> lastAttemptAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => OperationRecordsCompanion.insert(
                operationUuid: operationUuid,
                kind: kind,
                contextJson: contextJson,
                payloadJson: payloadJson,
                payloadHash: payloadHash,
                state: state,
                replaySafe: replaySafe,
                serverRecordId: serverRecordId,
                createdAt: createdAt,
                lastAttemptAt: lastAttemptAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$OperationRecordsTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $OperationRecordsTable,
      OperationRecord,
      $$OperationRecordsTableFilterComposer,
      $$OperationRecordsTableOrderingComposer,
      $$OperationRecordsTableAnnotationComposer,
      $$OperationRecordsTableCreateCompanionBuilder,
      $$OperationRecordsTableUpdateCompanionBuilder,
      (
        OperationRecord,
        BaseReferences<
          _$LocalDatabase,
          $OperationRecordsTable,
          OperationRecord
        >,
      ),
      OperationRecord,
      PrefetchHooks Function()
    >;
typedef $$PreparedSnapshotsTableCreateCompanionBuilder =
    PreparedSnapshotsCompanion Function({
      Value<int> id,
      required String env,
      required String userId,
      required String companyId,
      required String branchId,
      required int revision,
      required DateTime leaseExpiresAt,
      required String snapshotJson,
    });
typedef $$PreparedSnapshotsTableUpdateCompanionBuilder =
    PreparedSnapshotsCompanion Function({
      Value<int> id,
      Value<String> env,
      Value<String> userId,
      Value<String> companyId,
      Value<String> branchId,
      Value<int> revision,
      Value<DateTime> leaseExpiresAt,
      Value<String> snapshotJson,
    });

class $$PreparedSnapshotsTableFilterComposer
    extends Composer<_$LocalDatabase, $PreparedSnapshotsTable> {
  $$PreparedSnapshotsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get revision => $composableBuilder(
    column: $table.revision,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get leaseExpiresAt => $composableBuilder(
    column: $table.leaseExpiresAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get snapshotJson => $composableBuilder(
    column: $table.snapshotJson,
    builder: (column) => ColumnFilters(column),
  );
}

class $$PreparedSnapshotsTableOrderingComposer
    extends Composer<_$LocalDatabase, $PreparedSnapshotsTable> {
  $$PreparedSnapshotsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get revision => $composableBuilder(
    column: $table.revision,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get leaseExpiresAt => $composableBuilder(
    column: $table.leaseExpiresAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get snapshotJson => $composableBuilder(
    column: $table.snapshotJson,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$PreparedSnapshotsTableAnnotationComposer
    extends Composer<_$LocalDatabase, $PreparedSnapshotsTable> {
  $$PreparedSnapshotsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get env =>
      $composableBuilder(column: $table.env, builder: (column) => column);

  GeneratedColumn<String> get userId =>
      $composableBuilder(column: $table.userId, builder: (column) => column);

  GeneratedColumn<String> get companyId =>
      $composableBuilder(column: $table.companyId, builder: (column) => column);

  GeneratedColumn<String> get branchId =>
      $composableBuilder(column: $table.branchId, builder: (column) => column);

  GeneratedColumn<int> get revision =>
      $composableBuilder(column: $table.revision, builder: (column) => column);

  GeneratedColumn<DateTime> get leaseExpiresAt => $composableBuilder(
    column: $table.leaseExpiresAt,
    builder: (column) => column,
  );

  GeneratedColumn<String> get snapshotJson => $composableBuilder(
    column: $table.snapshotJson,
    builder: (column) => column,
  );
}

class $$PreparedSnapshotsTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $PreparedSnapshotsTable,
          PreparedSnapshot,
          $$PreparedSnapshotsTableFilterComposer,
          $$PreparedSnapshotsTableOrderingComposer,
          $$PreparedSnapshotsTableAnnotationComposer,
          $$PreparedSnapshotsTableCreateCompanionBuilder,
          $$PreparedSnapshotsTableUpdateCompanionBuilder,
          (
            PreparedSnapshot,
            BaseReferences<
              _$LocalDatabase,
              $PreparedSnapshotsTable,
              PreparedSnapshot
            >,
          ),
          PreparedSnapshot,
          PrefetchHooks Function()
        > {
  $$PreparedSnapshotsTableTableManager(
    _$LocalDatabase db,
    $PreparedSnapshotsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PreparedSnapshotsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PreparedSnapshotsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PreparedSnapshotsTableAnnotationComposer(
                $db: db,
                $table: table,
              ),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> env = const Value.absent(),
                Value<String> userId = const Value.absent(),
                Value<String> companyId = const Value.absent(),
                Value<String> branchId = const Value.absent(),
                Value<int> revision = const Value.absent(),
                Value<DateTime> leaseExpiresAt = const Value.absent(),
                Value<String> snapshotJson = const Value.absent(),
              }) => PreparedSnapshotsCompanion(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                revision: revision,
                leaseExpiresAt: leaseExpiresAt,
                snapshotJson: snapshotJson,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String env,
                required String userId,
                required String companyId,
                required String branchId,
                required int revision,
                required DateTime leaseExpiresAt,
                required String snapshotJson,
              }) => PreparedSnapshotsCompanion.insert(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                revision: revision,
                leaseExpiresAt: leaseExpiresAt,
                snapshotJson: snapshotJson,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$PreparedSnapshotsTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $PreparedSnapshotsTable,
      PreparedSnapshot,
      $$PreparedSnapshotsTableFilterComposer,
      $$PreparedSnapshotsTableOrderingComposer,
      $$PreparedSnapshotsTableAnnotationComposer,
      $$PreparedSnapshotsTableCreateCompanionBuilder,
      $$PreparedSnapshotsTableUpdateCompanionBuilder,
      (
        PreparedSnapshot,
        BaseReferences<
          _$LocalDatabase,
          $PreparedSnapshotsTable,
          PreparedSnapshot
        >,
      ),
      PreparedSnapshot,
      PrefetchHooks Function()
    >;
typedef $$OfflineDraftsTableCreateCompanionBuilder =
    OfflineDraftsCompanion Function({
      Value<int> id,
      required String env,
      required String userId,
      required String companyId,
      required String branchId,
      required String offReference,
      required String operationUuid,
      required int capturedAtDevice,
      required String payloadJson,
      required String payloadHash,
      required String status,
      Value<String?> serverRecordId,
      Value<String?> serverSerial,
      Value<String?> lastError,
    });
typedef $$OfflineDraftsTableUpdateCompanionBuilder =
    OfflineDraftsCompanion Function({
      Value<int> id,
      Value<String> env,
      Value<String> userId,
      Value<String> companyId,
      Value<String> branchId,
      Value<String> offReference,
      Value<String> operationUuid,
      Value<int> capturedAtDevice,
      Value<String> payloadJson,
      Value<String> payloadHash,
      Value<String> status,
      Value<String?> serverRecordId,
      Value<String?> serverSerial,
      Value<String?> lastError,
    });

class $$OfflineDraftsTableFilterComposer
    extends Composer<_$LocalDatabase, $OfflineDraftsTable> {
  $$OfflineDraftsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get offReference => $composableBuilder(
    column: $table.offReference,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get capturedAtDevice => $composableBuilder(
    column: $table.capturedAtDevice,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get serverRecordId => $composableBuilder(
    column: $table.serverRecordId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get serverSerial => $composableBuilder(
    column: $table.serverSerial,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get previousServerSerial => $composableBuilder(
    column: $table.previousServerSerial,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get lastError => $composableBuilder(
    column: $table.lastError,
    builder: (column) => ColumnFilters(column),
  );
}

class $$OfflineDraftsTableOrderingComposer
    extends Composer<_$LocalDatabase, $OfflineDraftsTable> {
  $$OfflineDraftsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get offReference => $composableBuilder(
    column: $table.offReference,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get capturedAtDevice => $composableBuilder(
    column: $table.capturedAtDevice,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get serverRecordId => $composableBuilder(
    column: $table.serverRecordId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get serverSerial => $composableBuilder(
    column: $table.serverSerial,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get previousServerSerial => $composableBuilder(
    column: $table.previousServerSerial,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get lastError => $composableBuilder(
    column: $table.lastError,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$OfflineDraftsTableAnnotationComposer
    extends Composer<_$LocalDatabase, $OfflineDraftsTable> {
  $$OfflineDraftsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get env =>
      $composableBuilder(column: $table.env, builder: (column) => column);

  GeneratedColumn<String> get userId =>
      $composableBuilder(column: $table.userId, builder: (column) => column);

  GeneratedColumn<String> get companyId =>
      $composableBuilder(column: $table.companyId, builder: (column) => column);

  GeneratedColumn<String> get branchId =>
      $composableBuilder(column: $table.branchId, builder: (column) => column);

  GeneratedColumn<String> get offReference => $composableBuilder(
    column: $table.offReference,
    builder: (column) => column,
  );

  GeneratedColumn<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => column,
  );

  GeneratedColumn<int> get capturedAtDevice => $composableBuilder(
    column: $table.capturedAtDevice,
    builder: (column) => column,
  );

  GeneratedColumn<String> get payloadJson => $composableBuilder(
    column: $table.payloadJson,
    builder: (column) => column,
  );

  GeneratedColumn<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => column,
  );

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<String> get serverRecordId => $composableBuilder(
    column: $table.serverRecordId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get serverSerial => $composableBuilder(
    column: $table.serverSerial,
    builder: (column) => column,
  );

  GeneratedColumn<String> get previousServerSerial => $composableBuilder(
    column: $table.previousServerSerial,
    builder: (column) => column,
  );

  GeneratedColumn<String> get lastError =>
      $composableBuilder(column: $table.lastError, builder: (column) => column);
}

class $$OfflineDraftsTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $OfflineDraftsTable,
          OfflineDraft,
          $$OfflineDraftsTableFilterComposer,
          $$OfflineDraftsTableOrderingComposer,
          $$OfflineDraftsTableAnnotationComposer,
          $$OfflineDraftsTableCreateCompanionBuilder,
          $$OfflineDraftsTableUpdateCompanionBuilder,
          (
            OfflineDraft,
            BaseReferences<_$LocalDatabase, $OfflineDraftsTable, OfflineDraft>,
          ),
          OfflineDraft,
          PrefetchHooks Function()
        > {
  $$OfflineDraftsTableTableManager(
    _$LocalDatabase db,
    $OfflineDraftsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$OfflineDraftsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$OfflineDraftsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$OfflineDraftsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> env = const Value.absent(),
                Value<String> userId = const Value.absent(),
                Value<String> companyId = const Value.absent(),
                Value<String> branchId = const Value.absent(),
                Value<String> offReference = const Value.absent(),
                Value<String> operationUuid = const Value.absent(),
                Value<int> capturedAtDevice = const Value.absent(),
                Value<String> payloadJson = const Value.absent(),
                Value<String> payloadHash = const Value.absent(),
                Value<String> status = const Value.absent(),
                Value<String?> serverRecordId = const Value.absent(),
                Value<String?> serverSerial = const Value.absent(),
                Value<String?> previousServerSerial = const Value.absent(),
                Value<String?> lastError = const Value.absent(),
              }) => OfflineDraftsCompanion(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                offReference: offReference,
                operationUuid: operationUuid,
                capturedAtDevice: capturedAtDevice,
                payloadJson: payloadJson,
                payloadHash: payloadHash,
                status: status,
                serverRecordId: serverRecordId,
                serverSerial: serverSerial,
                previousServerSerial: previousServerSerial,
                lastError: lastError,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String env,
                required String userId,
                required String companyId,
                required String branchId,
                required String offReference,
                required String operationUuid,
                required int capturedAtDevice,
                required String payloadJson,
                required String payloadHash,
                required String status,
                Value<String?> serverRecordId = const Value.absent(),
                Value<String?> serverSerial = const Value.absent(),
                Value<String?> previousServerSerial = const Value.absent(),
                Value<String?> lastError = const Value.absent(),
              }) => OfflineDraftsCompanion.insert(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                offReference: offReference,
                operationUuid: operationUuid,
                capturedAtDevice: capturedAtDevice,
                payloadJson: payloadJson,
                payloadHash: payloadHash,
                status: status,
                serverRecordId: serverRecordId,
                serverSerial: serverSerial,
                previousServerSerial: previousServerSerial,
                lastError: lastError,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$OfflineDraftsTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $OfflineDraftsTable,
      OfflineDraft,
      $$OfflineDraftsTableFilterComposer,
      $$OfflineDraftsTableOrderingComposer,
      $$OfflineDraftsTableAnnotationComposer,
      $$OfflineDraftsTableCreateCompanionBuilder,
      $$OfflineDraftsTableUpdateCompanionBuilder,
      (
        OfflineDraft,
        BaseReferences<_$LocalDatabase, $OfflineDraftsTable, OfflineDraft>,
      ),
      OfflineDraft,
      PrefetchHooks Function()
    >;
typedef $$OfflineDraftEventsTableCreateCompanionBuilder =
    OfflineDraftEventsCompanion Function({
      Value<int> id,
      required String env,
      required String userId,
      required String companyId,
      required String branchId,
      required String eventUuid,
      required String operationUuid,
      required String offReference,
      required String event,
      required int occurredAtDevice,
      Value<int?> deliveredAt,
    });
typedef $$OfflineDraftEventsTableUpdateCompanionBuilder =
    OfflineDraftEventsCompanion Function({
      Value<int> id,
      Value<String> env,
      Value<String> userId,
      Value<String> companyId,
      Value<String> branchId,
      Value<String> eventUuid,
      Value<String> operationUuid,
      Value<String> offReference,
      Value<String> event,
      Value<int> occurredAtDevice,
      Value<int?> deliveredAt,
    });

class $$OfflineDraftEventsTableFilterComposer
    extends Composer<_$LocalDatabase, $OfflineDraftEventsTable> {
  $$OfflineDraftEventsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get eventUuid => $composableBuilder(
    column: $table.eventUuid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get offReference => $composableBuilder(
    column: $table.offReference,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get event => $composableBuilder(
    column: $table.event,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get occurredAtDevice => $composableBuilder(
    column: $table.occurredAtDevice,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get deliveredAt => $composableBuilder(
    column: $table.deliveredAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$OfflineDraftEventsTableOrderingComposer
    extends Composer<_$LocalDatabase, $OfflineDraftEventsTable> {
  $$OfflineDraftEventsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get eventUuid => $composableBuilder(
    column: $table.eventUuid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get offReference => $composableBuilder(
    column: $table.offReference,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get event => $composableBuilder(
    column: $table.event,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get occurredAtDevice => $composableBuilder(
    column: $table.occurredAtDevice,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get deliveredAt => $composableBuilder(
    column: $table.deliveredAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$OfflineDraftEventsTableAnnotationComposer
    extends Composer<_$LocalDatabase, $OfflineDraftEventsTable> {
  $$OfflineDraftEventsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get env =>
      $composableBuilder(column: $table.env, builder: (column) => column);

  GeneratedColumn<String> get userId =>
      $composableBuilder(column: $table.userId, builder: (column) => column);

  GeneratedColumn<String> get companyId =>
      $composableBuilder(column: $table.companyId, builder: (column) => column);

  GeneratedColumn<String> get branchId =>
      $composableBuilder(column: $table.branchId, builder: (column) => column);

  GeneratedColumn<String> get eventUuid =>
      $composableBuilder(column: $table.eventUuid, builder: (column) => column);

  GeneratedColumn<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => column,
  );

  GeneratedColumn<String> get offReference => $composableBuilder(
    column: $table.offReference,
    builder: (column) => column,
  );

  GeneratedColumn<String> get event =>
      $composableBuilder(column: $table.event, builder: (column) => column);

  GeneratedColumn<int> get occurredAtDevice => $composableBuilder(
    column: $table.occurredAtDevice,
    builder: (column) => column,
  );

  GeneratedColumn<int> get deliveredAt => $composableBuilder(
    column: $table.deliveredAt,
    builder: (column) => column,
  );
}

class $$OfflineDraftEventsTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $OfflineDraftEventsTable,
          OfflineDraftEvent,
          $$OfflineDraftEventsTableFilterComposer,
          $$OfflineDraftEventsTableOrderingComposer,
          $$OfflineDraftEventsTableAnnotationComposer,
          $$OfflineDraftEventsTableCreateCompanionBuilder,
          $$OfflineDraftEventsTableUpdateCompanionBuilder,
          (
            OfflineDraftEvent,
            BaseReferences<
              _$LocalDatabase,
              $OfflineDraftEventsTable,
              OfflineDraftEvent
            >,
          ),
          OfflineDraftEvent,
          PrefetchHooks Function()
        > {
  $$OfflineDraftEventsTableTableManager(
    _$LocalDatabase db,
    $OfflineDraftEventsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$OfflineDraftEventsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$OfflineDraftEventsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$OfflineDraftEventsTableAnnotationComposer(
                $db: db,
                $table: table,
              ),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> env = const Value.absent(),
                Value<String> userId = const Value.absent(),
                Value<String> companyId = const Value.absent(),
                Value<String> branchId = const Value.absent(),
                Value<String> eventUuid = const Value.absent(),
                Value<String> operationUuid = const Value.absent(),
                Value<String> offReference = const Value.absent(),
                Value<String> event = const Value.absent(),
                Value<int> occurredAtDevice = const Value.absent(),
                Value<int?> deliveredAt = const Value.absent(),
              }) => OfflineDraftEventsCompanion(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                eventUuid: eventUuid,
                operationUuid: operationUuid,
                offReference: offReference,
                event: event,
                occurredAtDevice: occurredAtDevice,
                deliveredAt: deliveredAt,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String env,
                required String userId,
                required String companyId,
                required String branchId,
                required String eventUuid,
                required String operationUuid,
                required String offReference,
                required String event,
                required int occurredAtDevice,
                Value<int?> deliveredAt = const Value.absent(),
              }) => OfflineDraftEventsCompanion.insert(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                eventUuid: eventUuid,
                operationUuid: operationUuid,
                offReference: offReference,
                event: event,
                occurredAtDevice: occurredAtDevice,
                deliveredAt: deliveredAt,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$OfflineDraftEventsTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $OfflineDraftEventsTable,
      OfflineDraftEvent,
      $$OfflineDraftEventsTableFilterComposer,
      $$OfflineDraftEventsTableOrderingComposer,
      $$OfflineDraftEventsTableAnnotationComposer,
      $$OfflineDraftEventsTableCreateCompanionBuilder,
      $$OfflineDraftEventsTableUpdateCompanionBuilder,
      (
        OfflineDraftEvent,
        BaseReferences<
          _$LocalDatabase,
          $OfflineDraftEventsTable,
          OfflineDraftEvent
        >,
      ),
      OfflineDraftEvent,
      PrefetchHooks Function()
    >;
typedef $$OfflineNumbersTableCreateCompanionBuilder =
    OfflineNumbersCompanion Function({
      Value<int> id,
      required String env,
      required String userId,
      required String companyId,
      required String branchId,
      required String deviceId,
      required String documentType,
      required int blockId,
      required String branchCode,
      required String seriesCode,
      required int seriesNumber,
      required String invoiceNo,
      required String status,
      Value<String?> operationUuid,
      Value<int?> takenAt,
    });
typedef $$OfflineNumbersTableUpdateCompanionBuilder =
    OfflineNumbersCompanion Function({
      Value<int> id,
      Value<String> env,
      Value<String> userId,
      Value<String> companyId,
      Value<String> branchId,
      Value<String> deviceId,
      Value<String> documentType,
      Value<int> blockId,
      Value<String> branchCode,
      Value<String> seriesCode,
      Value<int> seriesNumber,
      Value<String> invoiceNo,
      Value<String> status,
      Value<String?> operationUuid,
      Value<int?> takenAt,
    });

class $$OfflineNumbersTableFilterComposer
    extends Composer<_$LocalDatabase, $OfflineNumbersTable> {
  $$OfflineNumbersTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get deviceId => $composableBuilder(
    column: $table.deviceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get documentType => $composableBuilder(
    column: $table.documentType,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get blockId => $composableBuilder(
    column: $table.blockId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchCode => $composableBuilder(
    column: $table.branchCode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get seriesCode => $composableBuilder(
    column: $table.seriesCode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get seriesNumber => $composableBuilder(
    column: $table.seriesNumber,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get invoiceNo => $composableBuilder(
    column: $table.invoiceNo,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get takenAt => $composableBuilder(
    column: $table.takenAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$OfflineNumbersTableOrderingComposer
    extends Composer<_$LocalDatabase, $OfflineNumbersTable> {
  $$OfflineNumbersTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get deviceId => $composableBuilder(
    column: $table.deviceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get documentType => $composableBuilder(
    column: $table.documentType,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get blockId => $composableBuilder(
    column: $table.blockId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchCode => $composableBuilder(
    column: $table.branchCode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get seriesCode => $composableBuilder(
    column: $table.seriesCode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get seriesNumber => $composableBuilder(
    column: $table.seriesNumber,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get invoiceNo => $composableBuilder(
    column: $table.invoiceNo,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get takenAt => $composableBuilder(
    column: $table.takenAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$OfflineNumbersTableAnnotationComposer
    extends Composer<_$LocalDatabase, $OfflineNumbersTable> {
  $$OfflineNumbersTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get env =>
      $composableBuilder(column: $table.env, builder: (column) => column);

  GeneratedColumn<String> get userId =>
      $composableBuilder(column: $table.userId, builder: (column) => column);

  GeneratedColumn<String> get companyId =>
      $composableBuilder(column: $table.companyId, builder: (column) => column);

  GeneratedColumn<String> get branchId =>
      $composableBuilder(column: $table.branchId, builder: (column) => column);

  GeneratedColumn<String> get deviceId =>
      $composableBuilder(column: $table.deviceId, builder: (column) => column);

  GeneratedColumn<String> get documentType => $composableBuilder(
    column: $table.documentType,
    builder: (column) => column,
  );

  GeneratedColumn<int> get blockId =>
      $composableBuilder(column: $table.blockId, builder: (column) => column);

  GeneratedColumn<String> get branchCode => $composableBuilder(
    column: $table.branchCode,
    builder: (column) => column,
  );

  GeneratedColumn<String> get seriesCode => $composableBuilder(
    column: $table.seriesCode,
    builder: (column) => column,
  );

  GeneratedColumn<int> get seriesNumber => $composableBuilder(
    column: $table.seriesNumber,
    builder: (column) => column,
  );

  GeneratedColumn<String> get invoiceNo =>
      $composableBuilder(column: $table.invoiceNo, builder: (column) => column);

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => column,
  );

  GeneratedColumn<int> get takenAt =>
      $composableBuilder(column: $table.takenAt, builder: (column) => column);
}

class $$OfflineNumbersTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $OfflineNumbersTable,
          OfflineNumber,
          $$OfflineNumbersTableFilterComposer,
          $$OfflineNumbersTableOrderingComposer,
          $$OfflineNumbersTableAnnotationComposer,
          $$OfflineNumbersTableCreateCompanionBuilder,
          $$OfflineNumbersTableUpdateCompanionBuilder,
          (
            OfflineNumber,
            BaseReferences<
              _$LocalDatabase,
              $OfflineNumbersTable,
              OfflineNumber
            >,
          ),
          OfflineNumber,
          PrefetchHooks Function()
        > {
  $$OfflineNumbersTableTableManager(
    _$LocalDatabase db,
    $OfflineNumbersTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$OfflineNumbersTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$OfflineNumbersTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$OfflineNumbersTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> env = const Value.absent(),
                Value<String> userId = const Value.absent(),
                Value<String> companyId = const Value.absent(),
                Value<String> branchId = const Value.absent(),
                Value<String> deviceId = const Value.absent(),
                Value<String> documentType = const Value.absent(),
                Value<int> blockId = const Value.absent(),
                Value<String> branchCode = const Value.absent(),
                Value<String> seriesCode = const Value.absent(),
                Value<int> seriesNumber = const Value.absent(),
                Value<String> invoiceNo = const Value.absent(),
                Value<String> status = const Value.absent(),
                Value<String?> operationUuid = const Value.absent(),
                Value<int?> takenAt = const Value.absent(),
              }) => OfflineNumbersCompanion(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                deviceId: deviceId,
                documentType: documentType,
                blockId: blockId,
                branchCode: branchCode,
                seriesCode: seriesCode,
                seriesNumber: seriesNumber,
                invoiceNo: invoiceNo,
                status: status,
                operationUuid: operationUuid,
                takenAt: takenAt,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String env,
                required String userId,
                required String companyId,
                required String branchId,
                required String deviceId,
                required String documentType,
                required int blockId,
                required String branchCode,
                required String seriesCode,
                required int seriesNumber,
                required String invoiceNo,
                required String status,
                Value<String?> operationUuid = const Value.absent(),
                Value<int?> takenAt = const Value.absent(),
              }) => OfflineNumbersCompanion.insert(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                deviceId: deviceId,
                documentType: documentType,
                blockId: blockId,
                branchCode: branchCode,
                seriesCode: seriesCode,
                seriesNumber: seriesNumber,
                invoiceNo: invoiceNo,
                status: status,
                operationUuid: operationUuid,
                takenAt: takenAt,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$OfflineNumbersTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $OfflineNumbersTable,
      OfflineNumber,
      $$OfflineNumbersTableFilterComposer,
      $$OfflineNumbersTableOrderingComposer,
      $$OfflineNumbersTableAnnotationComposer,
      $$OfflineNumbersTableCreateCompanionBuilder,
      $$OfflineNumbersTableUpdateCompanionBuilder,
      (
        OfflineNumber,
        BaseReferences<_$LocalDatabase, $OfflineNumbersTable, OfflineNumber>,
      ),
      OfflineNumber,
      PrefetchHooks Function()
    >;
typedef $$OfflineIssuedInvoicesTableCreateCompanionBuilder =
    OfflineIssuedInvoicesCompanion Function({
      Value<int> id,
      required String env,
      required String userId,
      required String companyId,
      required String branchId,
      required String operationUuid,
      required String deviceId,
      required int blockId,
      required int seriesNumber,
      required String invoiceNo,
      required String issuedDate,
      required int issuedAtDevice,
      required String printedTotalsJson,
      required String printJson,
      required String state,
      Value<String?> serverInvoiceId,
      Value<String?> resultJson,
      Value<String?> lastError,
    });
typedef $$OfflineIssuedInvoicesTableUpdateCompanionBuilder =
    OfflineIssuedInvoicesCompanion Function({
      Value<int> id,
      Value<String> env,
      Value<String> userId,
      Value<String> companyId,
      Value<String> branchId,
      Value<String> operationUuid,
      Value<String> deviceId,
      Value<int> blockId,
      Value<int> seriesNumber,
      Value<String> invoiceNo,
      Value<String> issuedDate,
      Value<int> issuedAtDevice,
      Value<String> printedTotalsJson,
      Value<String> printJson,
      Value<String> state,
      Value<String?> serverInvoiceId,
      Value<String?> resultJson,
      Value<String?> lastError,
    });

class $$OfflineIssuedInvoicesTableFilterComposer
    extends Composer<_$LocalDatabase, $OfflineIssuedInvoicesTable> {
  $$OfflineIssuedInvoicesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get deviceId => $composableBuilder(
    column: $table.deviceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get blockId => $composableBuilder(
    column: $table.blockId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get seriesNumber => $composableBuilder(
    column: $table.seriesNumber,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get invoiceNo => $composableBuilder(
    column: $table.invoiceNo,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get issuedDate => $composableBuilder(
    column: $table.issuedDate,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get issuedAtDevice => $composableBuilder(
    column: $table.issuedAtDevice,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get printedTotalsJson => $composableBuilder(
    column: $table.printedTotalsJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get printJson => $composableBuilder(
    column: $table.printJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get state => $composableBuilder(
    column: $table.state,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get serverInvoiceId => $composableBuilder(
    column: $table.serverInvoiceId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get resultJson => $composableBuilder(
    column: $table.resultJson,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get lastError => $composableBuilder(
    column: $table.lastError,
    builder: (column) => ColumnFilters(column),
  );
}

class $$OfflineIssuedInvoicesTableOrderingComposer
    extends Composer<_$LocalDatabase, $OfflineIssuedInvoicesTable> {
  $$OfflineIssuedInvoicesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get env => $composableBuilder(
    column: $table.env,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get userId => $composableBuilder(
    column: $table.userId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get companyId => $composableBuilder(
    column: $table.companyId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get branchId => $composableBuilder(
    column: $table.branchId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get deviceId => $composableBuilder(
    column: $table.deviceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get blockId => $composableBuilder(
    column: $table.blockId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get seriesNumber => $composableBuilder(
    column: $table.seriesNumber,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get invoiceNo => $composableBuilder(
    column: $table.invoiceNo,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get issuedDate => $composableBuilder(
    column: $table.issuedDate,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get issuedAtDevice => $composableBuilder(
    column: $table.issuedAtDevice,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get printedTotalsJson => $composableBuilder(
    column: $table.printedTotalsJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get printJson => $composableBuilder(
    column: $table.printJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get state => $composableBuilder(
    column: $table.state,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get serverInvoiceId => $composableBuilder(
    column: $table.serverInvoiceId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get resultJson => $composableBuilder(
    column: $table.resultJson,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get lastError => $composableBuilder(
    column: $table.lastError,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$OfflineIssuedInvoicesTableAnnotationComposer
    extends Composer<_$LocalDatabase, $OfflineIssuedInvoicesTable> {
  $$OfflineIssuedInvoicesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get env =>
      $composableBuilder(column: $table.env, builder: (column) => column);

  GeneratedColumn<String> get userId =>
      $composableBuilder(column: $table.userId, builder: (column) => column);

  GeneratedColumn<String> get companyId =>
      $composableBuilder(column: $table.companyId, builder: (column) => column);

  GeneratedColumn<String> get branchId =>
      $composableBuilder(column: $table.branchId, builder: (column) => column);

  GeneratedColumn<String> get operationUuid => $composableBuilder(
    column: $table.operationUuid,
    builder: (column) => column,
  );

  GeneratedColumn<String> get deviceId =>
      $composableBuilder(column: $table.deviceId, builder: (column) => column);

  GeneratedColumn<int> get blockId =>
      $composableBuilder(column: $table.blockId, builder: (column) => column);

  GeneratedColumn<int> get seriesNumber => $composableBuilder(
    column: $table.seriesNumber,
    builder: (column) => column,
  );

  GeneratedColumn<String> get invoiceNo =>
      $composableBuilder(column: $table.invoiceNo, builder: (column) => column);

  GeneratedColumn<String> get issuedDate => $composableBuilder(
    column: $table.issuedDate,
    builder: (column) => column,
  );

  GeneratedColumn<int> get issuedAtDevice => $composableBuilder(
    column: $table.issuedAtDevice,
    builder: (column) => column,
  );

  GeneratedColumn<String> get printedTotalsJson => $composableBuilder(
    column: $table.printedTotalsJson,
    builder: (column) => column,
  );

  GeneratedColumn<String> get printJson =>
      $composableBuilder(column: $table.printJson, builder: (column) => column);

  GeneratedColumn<String> get state =>
      $composableBuilder(column: $table.state, builder: (column) => column);

  GeneratedColumn<String> get serverInvoiceId => $composableBuilder(
    column: $table.serverInvoiceId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get resultJson => $composableBuilder(
    column: $table.resultJson,
    builder: (column) => column,
  );

  GeneratedColumn<String> get lastError =>
      $composableBuilder(column: $table.lastError, builder: (column) => column);
}

class $$OfflineIssuedInvoicesTableTableManager
    extends
        RootTableManager<
          _$LocalDatabase,
          $OfflineIssuedInvoicesTable,
          OfflineIssuedInvoice,
          $$OfflineIssuedInvoicesTableFilterComposer,
          $$OfflineIssuedInvoicesTableOrderingComposer,
          $$OfflineIssuedInvoicesTableAnnotationComposer,
          $$OfflineIssuedInvoicesTableCreateCompanionBuilder,
          $$OfflineIssuedInvoicesTableUpdateCompanionBuilder,
          (
            OfflineIssuedInvoice,
            BaseReferences<
              _$LocalDatabase,
              $OfflineIssuedInvoicesTable,
              OfflineIssuedInvoice
            >,
          ),
          OfflineIssuedInvoice,
          PrefetchHooks Function()
        > {
  $$OfflineIssuedInvoicesTableTableManager(
    _$LocalDatabase db,
    $OfflineIssuedInvoicesTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$OfflineIssuedInvoicesTableFilterComposer(
                $db: db,
                $table: table,
              ),
          createOrderingComposer: () =>
              $$OfflineIssuedInvoicesTableOrderingComposer(
                $db: db,
                $table: table,
              ),
          createComputedFieldComposer: () =>
              $$OfflineIssuedInvoicesTableAnnotationComposer(
                $db: db,
                $table: table,
              ),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> env = const Value.absent(),
                Value<String> userId = const Value.absent(),
                Value<String> companyId = const Value.absent(),
                Value<String> branchId = const Value.absent(),
                Value<String> operationUuid = const Value.absent(),
                Value<String> deviceId = const Value.absent(),
                Value<int> blockId = const Value.absent(),
                Value<int> seriesNumber = const Value.absent(),
                Value<String> invoiceNo = const Value.absent(),
                Value<String> issuedDate = const Value.absent(),
                Value<int> issuedAtDevice = const Value.absent(),
                Value<String> printedTotalsJson = const Value.absent(),
                Value<String> printJson = const Value.absent(),
                Value<String> state = const Value.absent(),
                Value<String?> serverInvoiceId = const Value.absent(),
                Value<String?> resultJson = const Value.absent(),
                Value<String?> lastError = const Value.absent(),
              }) => OfflineIssuedInvoicesCompanion(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                operationUuid: operationUuid,
                deviceId: deviceId,
                blockId: blockId,
                seriesNumber: seriesNumber,
                invoiceNo: invoiceNo,
                issuedDate: issuedDate,
                issuedAtDevice: issuedAtDevice,
                printedTotalsJson: printedTotalsJson,
                printJson: printJson,
                state: state,
                serverInvoiceId: serverInvoiceId,
                resultJson: resultJson,
                lastError: lastError,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String env,
                required String userId,
                required String companyId,
                required String branchId,
                required String operationUuid,
                required String deviceId,
                required int blockId,
                required int seriesNumber,
                required String invoiceNo,
                required String issuedDate,
                required int issuedAtDevice,
                required String printedTotalsJson,
                required String printJson,
                required String state,
                Value<String?> serverInvoiceId = const Value.absent(),
                Value<String?> resultJson = const Value.absent(),
                Value<String?> lastError = const Value.absent(),
              }) => OfflineIssuedInvoicesCompanion.insert(
                id: id,
                env: env,
                userId: userId,
                companyId: companyId,
                branchId: branchId,
                operationUuid: operationUuid,
                deviceId: deviceId,
                blockId: blockId,
                seriesNumber: seriesNumber,
                invoiceNo: invoiceNo,
                issuedDate: issuedDate,
                issuedAtDevice: issuedAtDevice,
                printedTotalsJson: printedTotalsJson,
                printJson: printJson,
                state: state,
                serverInvoiceId: serverInvoiceId,
                resultJson: resultJson,
                lastError: lastError,
              ),
          withReferenceMapper: (p0) => p0
              .map((e) => (e.readTable(table), BaseReferences(db, table, e)))
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$OfflineIssuedInvoicesTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDatabase,
      $OfflineIssuedInvoicesTable,
      OfflineIssuedInvoice,
      $$OfflineIssuedInvoicesTableFilterComposer,
      $$OfflineIssuedInvoicesTableOrderingComposer,
      $$OfflineIssuedInvoicesTableAnnotationComposer,
      $$OfflineIssuedInvoicesTableCreateCompanionBuilder,
      $$OfflineIssuedInvoicesTableUpdateCompanionBuilder,
      (
        OfflineIssuedInvoice,
        BaseReferences<
          _$LocalDatabase,
          $OfflineIssuedInvoicesTable,
          OfflineIssuedInvoice
        >,
      ),
      OfflineIssuedInvoice,
      PrefetchHooks Function()
    >;

class $LocalDatabaseManager {
  final _$LocalDatabase _db;
  $LocalDatabaseManager(this._db);
  $$CacheEntriesTableTableManager get cacheEntries =>
      $$CacheEntriesTableTableManager(_db, _db.cacheEntries);
  $$OperationRecordsTableTableManager get operationRecords =>
      $$OperationRecordsTableTableManager(_db, _db.operationRecords);
  $$PreparedSnapshotsTableTableManager get preparedSnapshots =>
      $$PreparedSnapshotsTableTableManager(_db, _db.preparedSnapshots);
  $$OfflineDraftsTableTableManager get offlineDrafts =>
      $$OfflineDraftsTableTableManager(_db, _db.offlineDrafts);
  $$OfflineDraftEventsTableTableManager get offlineDraftEvents =>
      $$OfflineDraftEventsTableTableManager(_db, _db.offlineDraftEvents);
  $$OfflineNumbersTableTableManager get offlineNumbers =>
      $$OfflineNumbersTableTableManager(_db, _db.offlineNumbers);
  $$OfflineIssuedInvoicesTableTableManager get offlineIssuedInvoices =>
      $$OfflineIssuedInvoicesTableTableManager(_db, _db.offlineIssuedInvoices);
}
